import ast
import json
import os
import sys

SKIP = {"node_modules", "build", "target", "dist", ".git", ".gradle", "venv", ".venv", "__pycache__"}

root = sys.argv[1]
out = []
failed = []
src_dirs = []
warnings = []


def add_src(value):
    if isinstance(value, str):
        value = value.strip("./") if value.strip("./") else ""
        if value and value not in src_dirs:
            src_dirs.append(value)


pyproject = os.path.join(root, "pyproject.toml")
if os.path.isfile(pyproject):
    try:
        import tomllib
        with open(pyproject, "rb") as fh:
            data = tomllib.load(fh)
        tool = data.get("tool", {})
        find = tool.get("setuptools", {}).get("packages", {})
        if isinstance(find, dict):
            where = find.get("find", {}).get("where", [])
            for w in ([where] if isinstance(where, str) else where):
                add_src(w)
        for p in tool.get("poetry", {}).get("packages", []):
            if isinstance(p, dict):
                add_src(p.get("from"))
        for p in tool.get("hatch", {}).get("build", {}).get("targets", {}).get("wheel", {}).get("packages", []):
            if isinstance(p, str) and "/" in p.strip("./"):
                add_src(os.path.dirname(p.strip("./")))
    except ImportError:
        warnings.append("tomllib missing (Python 3.11+ needed): pyproject.toml src layout not read, using src/ only")
    except Exception as exc:
        warnings.append("pyproject.toml not read: %s" % exc)

for dirpath, dirnames, filenames in os.walk(root):
    dirnames[:] = sorted(d for d in dirnames if d not in SKIP)
    for name in sorted(filenames):
        if not name.endswith(".py"):
            continue
        path = os.path.join(dirpath, name)
        rel = os.path.relpath(path, root).replace(os.sep, "/")
        try:
            with open(path, "rb") as fh:
                tree = ast.parse(fh.read(), filename=rel)
        except (SyntaxError, ValueError, OSError):
            failed.append(rel)
            continue
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for a in node.names:
                    out.append({"from": rel, "module": a.name, "level": 0, "names": [], "line": node.lineno})
            elif isinstance(node, ast.ImportFrom):
                out.append({"from": rel, "module": node.module or "", "level": node.level,
                            "names": [a.name for a in node.names], "line": node.lineno})
sys.stdout.write(json.dumps({
    "imports": out,
    "stdlib": sorted(getattr(sys, "stdlib_module_names", [])),
    "failed": failed,
    "srcDirs": src_dirs,
    "warnings": warnings,
}))
