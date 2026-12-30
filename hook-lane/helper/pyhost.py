# One resident python process that answers the Python hooks of a plugin, so a tool call starts nothing.
# It runs the hook's own file, unchanged and read anew each time, as a program of its own would run: a fresh __main__, its own input,
# output, arguments, environment and working folder.
# In: one JSON line { id, script, body, session, root, cwd } on stdin. Out: one line { id, code, stdout, stderr }, or { id, failed } wherever the hook
# may have gone another way than in a process of its own. The hook can be a guard: the lane then asks its own command.
import atexit
import io
import json
import os
import sys
import tempfile
import threading
import types

questions, answers = os.fdopen(os.dup(0), 'rb'), os.fdopen(os.dup(1), 'wb')
# A hook that goes around sys.stdin and sys.stdout, or a program it starts, meets these at 0 and 1: one byte to read, and nothing written yet.
TRAPS = tempfile.TemporaryFile(), tempfile.TemporaryFile()
TRAPS[0].write(b' ')
TRAPS[0].flush()
# What a program started with pipes reads and writes text in; on Windows that is the code page, not UTF-8.
FORMS = {name: {'encoding': s.encoding, 'errors': s.errors} for name in ('stdin', 'stdout', 'stderr') for s in (getattr(sys, name),)}
STREAMS = sys.stdin, sys.stdout, sys.stderr
PATH = sys.path[1:]  # without the helper's own folder
OWN = tuple(os.path.normcase(os.path.abspath(p)) + os.sep for p in PATH if p)
HOST = sys.modules['__main__']
compiled = {}


class Stream(io.BytesIO):
    """One of the hook's streams. Its number leads to a trap, or for stderr to the helper's own."""

    def __init__(self, number, data=b''):
        super().__init__(data)
        self.number = number

    def fileno(self):
        return self.number


def set_traps():
    for fd, trap in enumerate(TRAPS):
        os.dup2(trap.fileno(), fd)
        os.lseek(fd, 0, os.SEEK_SET)
    os.ftruncate(1, 0)


def is_untouched():
    """The place in a file is shared with whoever inherits it, so a program the hook started shows here as well."""
    return all(os.path.sameopenfile(trap.fileno(), fd) for fd, trap in enumerate(TRAPS)) and os.lseek(0, 0, os.SEEK_CUR) == 0 and os.fstat(1).st_size == 0


def code_of(script):
    """Compiled once for each state of the file: 40 ms for a long one, and a changed hook counts from the next question on."""
    seen = os.stat(script)
    state = seen.st_mtime_ns, seen.st_size
    if compiled.get(script, (None,))[0] != state:
        with open(script, 'rb') as f:
            compiled[script] = state, compile(f.read(), script, 'exec')
    return compiled[script][1]


def forget():
    """Modules from outside Python's own folders (those beside the hook) are read anew each time, as in a new process."""
    def is_foreign(module):
        file = getattr(module, '__file__', None)
        places = [file] if file else getattr(module, '__path__', ())  # a package without __init__.py has no file
        return module is not HOST and any(not os.path.normcase(os.path.abspath(place)).startswith(OWN) for place in places)

    for name in [name for name, module in list(sys.modules.items()) if is_foreign(module)]:
        del sys.modules[name]
    if 'logging' in sys.modules:  # its handlers write to the streams of this hook, and with one in place basicConfig does nothing
        root = sys.modules['logging'].root
        root.handlers.clear()
        root.setLevel('WARNING')
        root.manager.loggerDict.clear()


def run(script, body, extra, cwd):
    program = code_of(script)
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
        try:
            exec(program, main.__dict__)
        except SystemExit as end:
            if isinstance(end.code, int):
                code = end.code
            elif end.code is not None:
                print(end.code, file=sys.stderr)
                code = 1
        finally:
            if threading.active_count() > 1:
                os._exit(1)  # what the thread still prints is part of the answer, and here it would stand in the next one
        # As at the end of a process: what the hook registered may print the verdict, and what it left open is written out.
        atexit._run_exitfuncs()
        sys.stdout.flush()
        main.__dict__.clear()
        return {'code': code, 'stdout': out.getvalue().decode('utf-8', 'replace'), 'stderr': err.getvalue().decode('utf-8', 'replace')}
    finally:
        atexit._clear()  # after a crash
        os.chdir('/')  # Windows does not delete a folder some process stands in, and a chat's folder can be a worktree
        sys.stdin, sys.stdout, sys.stderr = sys.__stdin__, sys.__stdout__, sys.__stderr__ = STREAMS
        sys.modules['__main__'] = HOST
        sys.path[:] = PATH
        forget()
        if dict(os.environ) != before:
            os.environ.clear()
            os.environ.update(before)


os.chdir('/')
for line in questions:
    q = json.loads(line)
    set_traps()
    try:
        said = run(q['script'], q['body'].encode('utf-8'), {'CLAUDE_CODE_SESSION_ID': q['session'], 'CLAUDE_PLUGIN_ROOT': q['root']}, q.get('cwd'))
        if not is_untouched():
            said = {'failed': 'descriptor 0 or 1 used'}
    except BaseException as e:  # a crash of the hook, or trouble of the helper's own. The name alone: a message can hold what the hook was given
        said = {'failed': type(e).__name__}
    answers.write(json.dumps({'id': q['id'], **said}).encode('ascii') + b'\n')
    answers.flush()
