# One resident python process that answers the Python hooks of a plugin, so a tool call starts nothing.
# It runs the hook's own file, unchanged and read anew each time, as a program of its own would run: a fresh __main__, its own input,
# output, arguments, environment and working folder.
# In: one JSON line { id, script, body, session, root, cwd } on stdin. Out: one line { id, code, stdout, stderr }.
import io
import json
import os
import sys
import traceback
import types

questions, answers = os.fdopen(os.dup(0), 'rb'), os.fdopen(os.dup(1), 'wb')
for fd in (0, 1):
    os.dup2(os.open(os.devnull, os.O_RDWR), fd)  # a program that a hook starts inherits these, and would eat the next question
# What a program started with pipes reads and writes text in; on Windows that is the code page, not UTF-8.
FORMS = {name: {'encoding': s.encoding, 'errors': s.errors} for name in ('stdin', 'stdout', 'stderr') for s in (getattr(sys, name),)}
STREAMS = sys.stdin, sys.stdout, sys.stderr
PATH = sys.path[1:]  # without the helper's own folder
OWN = tuple(os.path.normcase(os.path.abspath(p)) + os.sep for p in PATH if p)
HOST = sys.modules['__main__']
compiled = {}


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
    for name, module in list(sys.modules.items()):
        file = getattr(module, '__file__', None)
        if module is not HOST and file and not os.path.normcase(os.path.abspath(file)).startswith(OWN):
            del sys.modules[name]


def run(script, body, extra, cwd):
    program = code_of(script)
    out, err = io.BytesIO(), io.BytesIO()
    before = dict(os.environ)
    main = types.ModuleType('__main__')
    main.__file__ = script
    try:
        os.environ.update(extra)
        try:
            os.chdir(cwd)
        except (OSError, TypeError):
            pass  # gone or not given: the root
        sys.stdin = io.TextIOWrapper(io.BytesIO(body), **FORMS['stdin'])
        sys.stdout = io.TextIOWrapper(out, **FORMS['stdout'])
        sys.stderr = io.TextIOWrapper(err, **FORMS['stderr'], write_through=True)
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
        except BaseException:
            traceback.print_exc()
            code = 1
        sys.stdout.flush()
        return {'code': code, 'stdout': out.getvalue().decode('utf-8', 'replace'), 'stderr': err.getvalue().decode('utf-8', 'replace')}
    finally:
        os.chdir('/')  # Windows does not delete a folder some process stands in, and a chat's folder can be a worktree
        sys.stdin, sys.stdout, sys.stderr = STREAMS
        sys.modules['__main__'] = HOST
        sys.path[:] = PATH
        forget()
        if dict(os.environ) != before:
            os.environ.clear()
            os.environ.update(before)


os.chdir('/')
for line in questions:
    q = json.loads(line)
    try:
        said = run(q['script'], q['body'].encode('utf-8'), {'CLAUDE_CODE_SESSION_ID': q['session'], 'CLAUDE_PLUGIN_ROOT': q['root']}, q.get('cwd'))
    except Exception as e:  # the helper's own trouble, not the hook's: the lane asks the hook's own command
        said = {'failed': f'{type(e).__name__}: {e}'}
    answers.write(json.dumps({'id': q['id'], **said}).encode('ascii') + b'\n')
    answers.flush()
