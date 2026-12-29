#!/usr/bin/env python3
"""Emscripten's module loader (-sMODULARIZE -sWASM_ASYNC_COMPILATION=0) as a plain function that is ready when it returns, and as an ES module:
the port's Python build starts the assembler with subprocess.run and needs the answer at once. usage: sync.py <file.js> <name>"""
import re, sys
p, name = sys.argv[1:]
s = open(p).read()


def sub(a, b, n=1):
    global s
    assert s.count(a) == n, (p, a, s.count(a))
    s = s.replace(a, b)


if "export default" not in s:
    s += "\nexport default %s;\n" % name
sub("async function %s(" % name, "function %s(" % name)
sub(";await async function(", ";void function(")
s = s.replace("if(runDependencies)await resolveRunDependencies();", "if(runDependencies)throw new Error('run dependencies');")
sub("await new Promise(resolve=>setTimeout(resolve,1));", "")
m = re.search(r'if\(instantiateWasm\)return new Promise\(resolve=>\{instantiateWasm\(info,\(inst,mod\)=>\{0;resolve\(receiveInstance\(inst\)\)\}\)\}\);', s)
assert m, p
s = s.replace(m.group(0), "if(instantiateWasm)return receiveInstance(instantiateWasm(info));")
open(p, "w").write(s)
