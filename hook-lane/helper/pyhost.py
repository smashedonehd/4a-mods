# One resident python process that answers the Python hooks of a plugin, so a tool call starts nothing.
# It runs the hook's own file, unchanged and read anew each time, as a program of its own would run: a fresh __main__, its own input,
# output, arguments, environment and working folder.
# In: one JSON line { id, script, body, session, root, cwd } on stdin. Out: one line { id, code, stdout, stderr }, or { id, failed } wherever the hook
# may have gone another way than in a process of its own. The hook can be a guard: the lane then asks its own command.
import atexit
import gc
import io
import json
import os
import signal
import site
import sys
import sysconfig
import tempfile
import threading
import types
import weakref
from importlib.machinery import ExtensionFileLoader, all_suffixes

questions, answers = os.fdopen(os.dup(0), 'rb'), os.fdopen(os.dup(1), 'wb')
# A hook that goes around sys.stdin and sys.stdout, or a program it starts, meets these at 0 and 1: one byte to read, and nothing written yet.
TRAPS = tempfile.TemporaryFile(), tempfile.TemporaryFile()
TRAPS[0].write(b' ')
TRAPS[0].flush()
# What a program started with pipes reads and writes text in; on Windows that is the code page, not UTF-8.
FORMS = {name: {'encoding': s.encoding, 'errors': s.errors} for name in ('stdin', 'stdout', 'stderr') for s in (getattr(sys, name),)}
STREAMS = sys.stdin, sys.stdout, sys.stderr
PATH = sys.path[1:]  # without the helper's own folder
# Python's own folders and those pip installs into. Not all of sys.path: what PYTHONPATH or a .pth file adds to it is somebody's own work.
OWN = tuple(os.path.normcase(os.path.abspath(p)) + os.sep for p in (
    *map(sysconfig.get_path, ('stdlib', 'platstdlib', 'purelib', 'platlib')), os.path.join(sys.base_prefix, 'DLLs'),
    *site.getsitepackages(), site.getusersitepackages()) if p and p not in site.PREFIXES)
HOST = sys.modules['__main__']
compiled = {}
streams = weakref.WeakSet()  # those somebody still holds
doubts = []  # what happened in this question that would go another way in a process of its own
loaded = set()  # C extensions


class Stream(io.BytesIO):
    """One of the hook's streams. Its number leads to a trap, or for stderr to the helper's own."""

    def __init__(self, number, data=b''):
        super().__init__(data)
        self.number = number
        streams.add(self)

    def fileno(self):
        return self.number

    def end(self):
        """The answer is taken. A process also writes out what a wrapper still keeps, or prints what a __del__ says, in an order only a process knows."""
        self.write = self.writelines = lambda data: doubts.append('words after its end')
        self.close = lambda: None  # one wrapper that goes may not close it to the words of the next


def create_module(self, spec, create=ExtensionFileLoader.create_module):
    """Many a C extension that is forgotten and loaded again breaks, and a hook can take the error for leave to let the call go."""
    if (self.name, self.path) in loaded:
        doubts.append('a C extension loaded twice')
    loaded.add((self.name, self.path))
    return create(self, spec)


ExtensionFileLoader.create_module = create_module


def set_traps():
    for fd, trap in enumerate(TRAPS):
        os.dup2(trap.fileno(), fd)
        os.lseek(fd, 0, os.SEEK_SET)
    os.ftruncate(1, 0)


def is_untouched():
    """The place in a file is shared with whoever inherits it, so a program the hook started shows here as well."""
    try:
        return all(os.path.sameopenfile(trap.fileno(), fd) for fd, trap in enumerate(TRAPS)) and os.lseek(0, 0, os.SEEK_CUR) == 0 and os.fstat(1).st_size == 0
    except OSError:
        return False  # closed


def code_of(script):
    """Compiled once for each state of the file: 40 ms for a long one, and a changed hook counts from the next question on."""
    seen = os.stat(script)
    state = seen.st_mtime_ns, seen.st_size
    if compiled.get(script, (None,))[0] != state:
        with open(script, 'rb') as f:
            compiled[script] = state, compile(f.read(), script, 'exec')
    return compiled[script][1]


def is_foreign(module):
    file = getattr(module, '__file__', None)
    places = [file] if file else getattr(module, '__path__', ())  # a package without __init__.py has no file
    return module is not HOST and any(not os.path.normcase(os.path.abspath(place)).startswith(OWN) for place in places)


# A sitecustomize on PYTHONPATH or an import in a .pth file: a process of its own reads such a module anew before the hook, here it is loaded for good.
STARTS_FOREIGN = any(map(is_foreign, list(sys.modules.values())))


def forget():
    """Modules from outside Python's own folders (those beside the hook) are read anew each time, as in a new process."""
    for name in [name for name, module in list(sys.modules.items()) if is_foreign(module)]:
        del sys.modules[name]
    if 'logging' in sys.modules:  # its handlers write to the streams of this hook, and with one in place basicConfig does nothing
        root = sys.modules['logging'].root
        root.handlers.clear()
        root.setLevel('WARNING')
        root.manager.loggerDict.clear()


def is_held():
    """Only a module that stays can hold one of these by now. The next hook would write its verdict into that stream, or find that handler in place."""
    log = sys.modules.get('logging')
    return bool(streams) or log is not None and any(
        handler is not None and handler is not log.lastResort and type(handler) is not log.NullHandler for handler in [ref() for ref in log._handlerList])


def run(script, body, extra, cwd):
    program = code_of(script)
    beside = {name.partition('.')[0] for name in os.listdir(os.path.dirname(script)) if '.' not in name or name.endswith(tuple(all_suffixes()))}
    if not beside.isdisjoint(sys.modules):  # a process of its own would import what stands beside it
        return {'failed': 'a module beside it has the name of one that is loaded'}
    out, err = Stream(1), Stream(2)
    before = dict(os.environ)
    main = types.ModuleType('__main__')
    main.__file__ = script
    try:
        os.environ.update(extra)
        try:
            os.chdir(cwd)
        except (OSError, TypeError):
            pass  # gone or not given: the root
        # Under both names: a hook that wraps sys.stdin.buffer anew would else drop the last hold on the old stream, and that closes the buffer.
        sys.stdin = sys.__stdin__ = io.TextIOWrapper(Stream(0, body), **FORMS['stdin'])
        sys.stdout = sys.__stdout__ = io.TextIOWrapper(out, **FORMS['stdout'], write_through=True)
        sys.stderr = sys.__stderr__ = io.TextIOWrapper(err, **FORMS['stderr'], write_through=True)
        sys.argv = [script]
        sys.path[:] = [os.path.dirname(script), *PATH]
        sys.modules['__main__'] = main
        code = 0
        if 'logging' in sys.modules:  # it puts itself on the list of what runs at the end only when it is loaded
            atexit.register(sys.modules['logging'].shutdown)
        try:
            exec(program, main.__dict__)
        except SystemExit as end:
            if isinstance(end.code, int):
                code = end.code & (0xFF if os.name == 'posix' else 0xFFFFFFFF)  # what the system keeps of it
            elif end.code is not None:
                print(end.code, file=sys.stderr)
                code = 1
        finally:
            if threading.active_count() > 1:
                os._exit(1)  # what the thread still prints is part of the answer, and here it would stand in the next one
        # As at the end of a process: what the hook registered may print the verdict, and what it left open is written out.
        atexit._run_exitfuncs()
        sys.stdout.flush()
        sys.stderr.flush()
        said = {'code': code, 'stdout': out.getvalue().decode('utf-8', 'replace'), 'stderr': err.getvalue().decode('utf-8', 'replace')}
        out.end()
        err.end()
        return said
    finally:
        if hasattr(signal, 'alarm'):
            signal.alarm(0)  # else a watchdog of this hook goes off in the next one
        atexit._clear()  # after a crash
        # Python gives the streams back before it lets go of anything, so what a __del__ prints still comes into them.
        sys.stdin, sys.stdout, sys.stderr = sys.__stdin__, sys.__stdout__, sys.__stderr__
        main.__dict__.clear()
        forget()
        gc.collect()
        weakref.finalize._registry.clear()  # after a crash, or for something that stays: not in the words of the next hook
        weakref.finalize._shutdown = weakref.finalize._registered_with_atexit = False  # as at the start of a process
        os.chdir('/')  # Windows does not delete a folder some process stands in, and a chat's folder can be a worktree
        sys.stdin, sys.stdout, sys.stderr = sys.__stdin__, sys.__stdout__, sys.__stderr__ = STREAMS
        sys.modules['__main__'] = HOST
        if dict(os.environ) != before:
            os.environ.clear()
            os.environ.update(before)


def doubt(said):
    """Why a process of its own may have said something else."""
    if not is_untouched():
        return 'descriptor 0 or 1 used'
    if doubts:
        return doubts[0]
    if is_held():
        return 'a stream or a log handler is still held'
    if said['code'] == 2 and not said['stderr'].strip() and '{' not in said['stdout']:
        return 'refused without a word'  # a program it started may have said why


os.chdir('/')
for line in questions:
    q = json.loads(line)
    set_traps()
    doubts.clear()
    try:
        said = {'failed': 'Python loads a module from elsewhere at its start'} if STARTS_FOREIGN else run(q['script'], q['body'].encode('utf-8'), {'CLAUDE_CODE_SESSION_ID': q['session'], 'CLAUDE_PLUGIN_ROOT': q['root']}, q.get('cwd'))
    except BaseException as e:  # a crash of the hook, or trouble of the helper's own. The name alone: a message can hold what the hook was given
        said = {'failed': type(e).__name__}
    gc.collect()  # what a crash held goes now, and not in the middle of the next hook
    gc.freeze()  # what is left stays: the next collection passes it over, else each takes 1 ms
    if 'failed' not in said and (why := doubt(said)):
        said = {'failed': why}
    answers.write(json.dumps({'id': q['id'], **said}).encode('ascii') + b'\n')
    answers.flush()
    if is_held():
        break
