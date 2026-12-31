# Run: python hook-lane/helper/pyhost_test.py
# The helper on made-up hooks, each beside the same file started as a program of its own: both must say the same.
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
# Under UTF-8, and under a code page as Windows has it, where a hook that prints any other letter crashes.
ENV = {**os.environ, 'PYTHONIOENCODING': sys.argv[1] if len(sys.argv) > 1 else 'utf-8', 'CLAUDE_CODE_SESSION_ID': 'chat-a', 'CLAUDE_PLUGIN_ROOT': '/plug'}
HOOKS = {
    'text': "import json, sys\nd = json.load(sys.stdin)\nprint(json.dumps({'got': d}))\n",
    'bytes': "import sys\nd = sys.stdin.buffer.read().decode('utf-8')\nsys.stdout.write(d)\n",
    'place': "import json, os, sys\nprint(json.dumps([os.getcwd(), sys.argv, os.environ['CLAUDE_CODE_SESSION_ID'], os.environ['CLAUDE_PLUGIN_ROOT'], sys.path[0], __name__, __file__, os.path.exists('here.txt')]))\n",
    'refuse': "import sys\nprint('no, because', file=sys.stderr)\nsys.exit(2)\n",
    'word': "import sys\nsys.exit('said and left')\n",
    'none': "import sys\nsys.exit()\n",
    'unprintable': "print('\\U0001f600')\n",
    'beside': "import helper_module\nhelper_module.count += 1\nprint(helper_module.count, helper_module.WORD)\n",
    'environment': "import os\nprint(os.environ.get('LEFT_BEHIND'))\nos.environ['LEFT_BEHIND'] = 'x'\n",
    'child': "import subprocess, sys\nprint(subprocess.run([sys.executable, '-c', 'print(1)'], capture_output=True, text=True).stdout)\n",
    'main': "import sys\nclass A: pass\nprint(sys.modules['__main__'].A is A)\n",
    'wrapped': "import io, sys\nsys.stdin = io.TextIOWrapper(sys.stdin.buffer, encoding='utf-8')\nsys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')\nprint(sys.stdin.read())\n",
    'detached': "import io, sys\nsys.stdin = io.TextIOWrapper(sys.stdin.detach(), encoding='utf-8')\nsys.stdout = io.TextIOWrapper(sys.stdout.detach(), encoding='utf-8')\nprint(sys.stdin.read())\n",
    'number': "import os, sys\nif os.name == 'nt':\n    import msvcrt\n    msvcrt.setmode(sys.stdin.fileno(), os.O_BINARY)\nprint(sys.stdin.fileno(), sys.stdout.fileno(), sys.stderr.fileno())\n",
    'at exit': "import atexit, sys\natexit.register(print, 'no')\nsys.exit(3)\n",
    'finalized': "import weakref\nclass A: pass\na = A()\nweakref.finalize(a, print, 'no')\n",
    'finalized before the rest': "import atexit, weakref\nclass A: pass\na, seen = A(), []\natexit.register(lambda: print('no', seen))\nweakref.finalize(a, seen.append, 'because')\n",
    'handler with a last word': "import logging\nclass Last(logging.Handler):\n    def close(self): print('no')\nlogging.getLogger().addHandler(Last())\n",
    'logged at exit': "import logging.handlers, sys\nlogging.getLogger().addHandler(logging.handlers.MemoryHandler(9, target=logging.StreamHandler(sys.stdout)))\nlogging.warning('no')\n",
    'alarm': "import signal\nif hasattr(signal, 'alarm'): signal.setitimer(signal.ITIMER_REAL, 0.1)\nprint('no')\n",
    'after the alarm': "import time\ntime.sleep(0.2)\nprint('no')\n",
    'joined': "import threading\nt = threading.Thread(target=print, args=('no',))\nt.start()\nt.join()\n",
    'logged': "import logging, sys\nlogging.basicConfig(format='%(message)s')\nlogging.warning('no, because')\nlog = logging.getLogger('guard')\nif not log.handlers:\n    log.addHandler(logging.StreamHandler())\nlog.error('of that')\nsys.exit(2)\n",
    'quieter': "import logging\nlogging.basicConfig(format='%(message)s')\nlogging.warning('no')\nlogging.getLogger().setLevel('ERROR')\n",
    'wrapped errors': "import io, sys\nsys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8')\nprint('no, because', file=sys.stderr)\nsys.exit(2)\n",
    'flushed': "import io, sys\nout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')\nprint('no', file=out, flush=True)\n",
    'beyond a byte': "import sys\nprint('no, because', file=sys.stderr)\nsys.exit(-254)\n",  # 2 on POSIX
    'on the path': "import path_module\npath_module.count += 1\nprint(path_module.count, path_module.WORD)\n",
}
# What the helper cannot do as a process of its own does it. It has to say so, and the lane asks the hook's own command.
NO_ANSWER = {
    'crash': "import atexit\natexit.register(print, 'left behind')\nprint('before')\nraise ValueError('made up')\n",
    'reads 0': "import os\nif b'tool' in os.read(0, 9999): print('no')\n",
    'opens 0': "try:\n    if 'tool' in open(0).read(): print('no')\nexcept Exception:\n    pass\n",
    'reads by number': "import os, sys\ntry:\n    if b'tool' in os.read(sys.stdin.fileno(), 9999): print('no')\nexcept Exception:\n    pass\n",
    'writes 1': "import os\nos.write(1, b'no')\n",
    'closes 1': "import os\nos.close(1)\n",
    'replaces 1': "import os\nos.dup2(os.open(os.devnull, os.O_RDWR), 1)\n",
    'child reads': "import subprocess, sys\nsubprocess.run([sys.executable, '-c', 'import sys; sys.stdin.read()'])\n",
    'caught child reads': "import subprocess, sys\nsubprocess.run([sys.executable, '-c', 'import sys; sys.stdin.read()'], capture_output=True)\n",
    'child writes': "import os\nos.system('echo no')\n",
    'keeps words back': "import io, sys\nout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')\nout.write('no')\n",
    # A process writes these out while it ends. Here they come after the answer, or never.
    'module keeps words back': "import helper_module, io, sys\nhelper_module.out = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')\nhelper_module.out.write('no')\n",
    'module keeps words back, another wrapper goes first': "import helper_module, io, sys\nhelper_module.out, out = [io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8') for _ in range(2)]\nhelper_module.out.write('no')\n",
    'cycle keeps words back': "import io, sys\nclass Out: pass\no = Out()\no.me, o.out = o, io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')\no.out.write('no')\n",
    'stdout keeps words back': "import io, sys\nclass Out:\n    def __init__(self, out): self.write, self.me = out.write, self\n    def flush(self): pass\nsys.stdout = Out(io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8'))\nprint('no')\n",
    'says it as it goes': "import sys\nclass Out:\n    def __del__(self): sys.stdout.write('no')\no = Out()\n",
    'says it as a cycle goes': "import sys\nclass Out:\n    def __del__(self): sys.stdout.write('no')\no = Out()\no.me = o\n",
    'stdout says it as it goes': "import sys\nclass Out:\n    def __init__(self): self.me = self\n    def flush(self): pass\n    def __del__(self):\n        import sys\n        print('no')\nsys.stdout = Out()\n",
    'says it in lines as it goes': "class Out:\n    def __del__(self):\n        import sys\n        sys.stdout.buffer.writelines([b'no'])\no = Out()\n",
    'crash that leaves a finalizer': "import threading, weakref\nweakref.finalize(threading.main_thread(), print, 'left behind')\nraise ValueError\n",
    'crash that keeps itself': "def main():\n    try:\n        raise ValueError\n    except ValueError as e:\n        kept = e\n        raise\nmain()\n",
    'child says why': "import subprocess, sys\nsubprocess.run([sys.executable, '-c', 'import sys; sys.exit(\"because\")'])\nsys.exit(2)\n",
}
# A thread that is left ends it: what it prints later would stand in the next hook's answer.
LEFT = {
    'thread': "import threading, time\nthreading.Thread(target=lambda: (time.sleep(0.3), print('no'))).start()\n",
    'daemon': "import threading, time\nthreading.Thread(target=lambda: (time.sleep(0.3), print('no')), daemon=True).start()\n",
    'pool': "import concurrent.futures, time\npool = concurrent.futures.ThreadPoolExecutor()\npool.submit(lambda: (time.sleep(0.3), print('no')))\n",
    'thread of a crash': "import threading, time\nthreading.Thread(target=lambda: time.sleep(0.3)).start()\nraise ValueError\n",
}


def own(script, body, cwd):
    p = subprocess.run([sys.executable, script], input=body.encode('utf-8'), capture_output=True, cwd=cwd, env=ENV)
    return {'code': p.returncode, 'stdout': p.stdout.decode('utf-8', 'replace'), 'stderr': p.stderr.decode('utf-8', 'replace')}


with tempfile.TemporaryDirectory() as tmp:
    tmp = os.path.realpath(tmp)
    chat, hooks = os.path.join(tmp, 'chat'), os.path.join(tmp, 'hooks')
    ENV['PYTHONPATH'] = os.path.join(tmp, 'lib')
    os.mkdir(chat), os.mkdir(hooks), os.mkdir(ENV['PYTHONPATH'])

    def write(name, text):
        with open(os.path.join(hooks, name + '.py'), 'w', encoding='utf-8') as f:
            f.write(text)
        return os.path.join(hooks, name + '.py')

    open(os.path.join(chat, 'here.txt'), 'w').close()
    for module in ('helper_module', '../lib/path_module'):
        write(module, "count = 0\nWORD = 'one'\n")
    paths = {name: write(name, text) for name, text in HOOKS.items()}

    def start():
        return subprocess.Popen([sys.executable, os.path.join(HERE, 'pyhost.py')], stdin=subprocess.PIPE, stdout=subprocess.PIPE, cwd=chat, env={**ENV, 'CLAUDE_CODE_SESSION_ID': 'older'})

    helper = start()

    def ask(script, body, cwd=chat):
        helper.stdin.write(json.dumps({'id': 7, 'script': script, 'body': body, 'session': 'chat-a', 'root': '/plug', 'cwd': cwd}).encode() + b'\n')
        helper.stdin.flush()
        line = helper.stdout.readline()
        return json.loads(line) if line else None

    try:
        body = json.dumps({'tool': 'Příliš žluťoučký kůň \u2028', 'n': [1, None]}, ensure_ascii=False)
        for again in range(2):  # the second time nothing of the first may be left
            for name, script in paths.items():
                said, real = ask(script, body), own(script, body, chat)
                assert said.pop('id') == 7
                if 'Traceback' in real['stderr']:  # a crash is its own command's to tell
                    real = {'failed': real['stderr'].strip().splitlines()[-1].partition(':')[0]}
                assert said == real, (name, said, real)
        print('ok   each hook says what its own process says, twice')

        for name, text in NO_ANSWER.items():
            said = ask(write(name, text), body)
            assert said and list(said) == ['id', 'failed'] and 'made up' not in said['failed'], (name, said)
            assert ask(paths['refuse'], body) == {'id': 7, **own(paths['refuse'], body, chat)}, ('and the next one is asked as ever', name)
        for name, text in LEFT.items():
            assert ask(write(name, text), body) is None and helper.wait(10) == 1, (name, 'ends the helper, which the lane sees')
            helper = start()
        parked = write('parked', "import io, sys\nif not hasattr(sys, 'out'): sys.out = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')\nprint('no', file=sys.out, flush=True)\n")
        assert list(ask(parked, '')) == ['id', 'failed'] and helper.wait(10) == 0, 'the next time the words would go to the stream of the first, so there is none'
        helper = start()
        parked = write('parked log', "import concurrent.futures._base as library, logging.handlers, sys\nif not library.LOGGER.handlers: library.LOGGER.addHandler(logging.handlers.MemoryHandler(9, target=logging.StreamHandler(sys.stdout)))\nlibrary.LOGGER.warning('no')\n")
        assert list(ask(parked, '')) == ['id', 'failed'] and helper.wait(10) == 0, "nor to a handler that one of Python's own modules keeps"
        early = write('../lib/sitecustomize', '')
        helper = start()
        assert list(ask(paths['none'], '')) == ['id', 'failed'], "a module of somebody's own that Python loads at its start is not read anew"
        os.remove(early)
        extension = next(name for name in ('_queue', '_bz2', '_lzma') if os.path.isfile(importlib.util.find_spec(name).origin))
        shutil.copy(importlib.util.find_spec(extension).origin, ENV['PYTHONPATH'])
        helper.kill(), helper.wait()
        helper = start()
        loads = write('loads', f"try:\n    import {extension}\nexcept ImportError:\n    pass\nprint('no')\n")
        assert [list(ask(loads, ''))[1] for _ in range(2)] == ['code', 'failed'], 'a C extension that does not load again would be taken for one that is missing'
        print('ok   what it cannot answer as a process does, it does not answer')

        kept = write('kept', "import os\nf = open('kept.txt', 'a')\nf.write('x')\ndef use(): return f\nprint(os.path.getsize('kept.txt'))\n")
        assert [ask(kept, '')['stdout'].strip() for _ in range(2)] == ['0', '1'], 'a file left open is written out'
        for place, word in (('one', 'first'), ('two', 'second'), ('two', 'third time')):  # a package without __init__.py, beside each hook
            os.makedirs(os.path.join(hooks, place, 'lib', 'deep'), exist_ok=True)
            write(place + '/lib/deep/rules', f"WORD = '{word}'\n")
            assert ask(write(place + '/packed', 'from lib.deep import rules\nprint(rules.WORD)\n'), '')['stdout'].strip() == word, 'its own rules, as they are now'
        print('ok   files left open, packages without __init__.py')

        ask(paths['finalized'], '')  # only the first finalizer of a process puts itself on the list of what runs at its end
        ask(write('finalizer that ends', "import sys, weakref\nclass A: pass\na = A()\nweakref.finalize(a, sys.exit)\n"), '')
        assert ask(paths['finalized'], '')['stdout'].split() == ['no'], 'the next finalizer has its word all the same'
        asked = write('asked', "import os, weakref\nclass A: pass\na = A()\nprint(os.path.exists('asked.txt'))\nopen('asked.txt', 'w').close()\nweakref.finalize(a, os.remove, 'asked.txt').atexit = False\n")
        assert [ask(asked, '')['stdout'].strip() for _ in range(2)] == ['False', 'True'], 'a finalizer that Python leaves out at the end is left out'
        os.mkdir(os.path.join(hooks, 'named'))
        open(os.path.join(hooks, 'named', 'json.txt'), 'w').close()  # nothing Python would import
        write('named/logging', "def warning(word): print(word)\n")
        named, body_of = write('named/guard', "import logging\nlogging.warning('no')\n"), lambda said: said.get('stdout', 'failed').strip()
        ask(paths['logged'], '')
        assert body_of(ask(named, '')) == 'failed', "Python's own logging is loaded by now, and a process would take the one beside the hook"
        helper.kill(), helper.wait()
        helper = start()
        assert [body_of(ask(named, '')) for _ in range(2)] == ['no', 'no'], 'while it is not, the hook gets its own'
        print('ok   finalizers, a module with the name of one of Python')

        for module, hook in (('helper_module', 'beside'), ('../lib/path_module', 'on the path')):
            write(module, "count = 5\nWORD = 'changed'\n")
            assert ask(paths[hook], '')['stdout'].split() == ['6', 'changed'], ('a changed module counts at once', hook)
        changed = write('text', "print('changed')\n")
        assert ask(changed, '')['stdout'].split() == ['changed'], 'and so does a changed hook'
        seen = os.stat(changed)
        os.utime(write('text', "print('in the same moment')\n"), ns=(seen.st_atime_ns, seen.st_mtime_ns))
        assert ask(changed, '')['stdout'].split() == ['in', 'the', 'same', 'moment'], 'also when only its size tells'
        own_module = write('own module', "import colorsys\nprint(hasattr(colorsys, 'seen'))\ncolorsys.seen = 1\n")
        assert [ask(own_module, '')['stdout'].strip() for _ in range(2)] == ['False', 'True'], "Python's own modules are loaded once"

        os.rename(chat, chat + '2')  # Windows refuses this while a process stands in the folder
        assert ask(paths['none'], '', chat)['code'] == 0, 'a folder that is gone costs nothing'
        assert 'FileNotFoundError' in ask(os.path.join(hooks, 'gone.py'), '')['failed'], 'a hook that is gone is no answer'
        assert 'ValueError' in ask(write('closes', 'import sys\nsys.stdout.close()\n'), '')['failed'], 'nor is one whose output cannot be read'
        assert ask(write('leaves', 'import os\nos._exit(3)\n'), '') is None and helper.wait(10) == 3, 'a hook that ends its process ends the helper, which the lane sees'
        print('ok   changes, missing folders and hooks, a hook that ends the process')
    finally:
        helper.kill()
        helper.wait()
    helper = subprocess.Popen([sys.executable, os.path.join(HERE, 'pyhost.py')], stdin=subprocess.PIPE)
    helper.stdin.close()
    assert helper.wait(10) == 0, 'it ends with its input'
print('pyhost: all checks passed with', ENV['PYTHONIOENCODING'])
if len(sys.argv) == 1:
    sys.exit(subprocess.run([sys.executable, __file__, 'cp1250']).returncode)