import ast
import json
import os
import sys

SKIP = {"node_modules", "build", "target", "dist", ".git", ".gradle", "venv", ".venv", "__pycache__"}

root = sys.argv[1]
out = []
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
            continue
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for a in node.names:
                    out.append({"from": rel, "module": a.name, "level": 0, "names": [], "line": node.lineno})
            elif isinstance(node, ast.ImportFrom):
                out.append({"from": rel, "module": node.module or "", "level": node.level,
                            "names": [a.name for a in node.names], "line": node.lineno})
sys.stdout.write(json.dumps(out))
