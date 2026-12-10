"""Confere no FreeCAD os STEP gravados pela página de testes em tests/output/.

Uso (Windows, FreeCAD 1.x instalado):
    "C:\\Program Files\\FreeCAD 1.1\\bin\\freecadcmd.exe" tests\\freecad_check.py

Para cada arquivo .step verifica: leitura sem erro, forma válida, número de sólidos,
sólidos fechados, volume igual ao calculado no navegador (arquivo .json ao lado),
tipos de superfície (B-spline/cilindro/plano, sem triangulação) e nomes das peças.
Termina com código 0 se tudo passou e 1 caso contrário. O relatório também é gravado em
tests/output/freecad_report.txt (o freecadcmd nem sempre mostra a saída no terminal).
"""
import glob
import json
import os
import sys

import FreeCAD as App
import Import
import Part

HERE = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.path.join(os.getcwd(), "tests")
OUT = os.path.join(HERE, "output")

failures = 0
_lines = []
_print = print


def print(*args):  # noqa: A001 - duplica a saída no relatório
    text = " ".join(str(a) for a in args)
    _lines.append(text)
    _print(text)


def finish(code):
    with open(os.path.join(OUT, "freecad_report.txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(_lines) + "\n")
    sys.exit(code)


def check(cond, msg):
    global failures
    print(("  OK    " if cond else "  FALHA ") + msg)
    if not cond:
        failures += 1


files = sorted(glob.glob(os.path.join(OUT, "*.step")))
if not files:
    print("Nenhum STEP em", OUT, "- rode antes tests/index.html com tools/serve.py.")
    os.makedirs(OUT, exist_ok=True)
    finish(1)

for path in files:
    name = os.path.basename(path)
    print(f"\n{name}  ({os.path.getsize(path) / 1024:.0f} kB)")
    meta_path = path[:-5] + ".json"
    meta = json.load(open(meta_path, encoding="utf-8")) if os.path.exists(meta_path) else {}

    shape = Part.Shape()
    shape.read(path)
    check(not shape.isNull(), "arquivo lido pelo FreeCAD (Part.read)")
    check(shape.isValid(), "forma válida (BRepCheck)")
    solids = shape.Solids
    expected_n = len(meta.get("volumes", [])) or None
    check(expected_n is None or len(solids) == expected_n, f"{len(solids)} sólido(s) (esperado {expected_n})")
    for i, s in enumerate(solids):
        check(s.isClosed() and s.isValid(), f"sólido {i + 1}: fechado e válido")
    vols = sorted(s.Volume for s in solids)
    if meta.get("volumes"):
        exp = sorted(meta["volumes"])
        for v, e in zip(vols, exp):
            # cônicas: as curvas de interseção flanco × cone traseiro/frontal têm tolerância de
            # alguns µm no OCCT; ao reler, o volume pode variar ~2e-5 (ver README)
            tol = 5e-5 if "conica" in name else 1e-5
            check(abs(v / e - 1) < tol, f"volume {v:.3f} mm³ = calculado no navegador {e:.3f} mm³ (tol. relativa {tol:g})")
    types = {}
    for f in shape.Faces:
        t = type(f.Surface).__name__
        types[t] = types.get(t, 0) + 1
    print("        superfícies:", ", ".join(f"{k}×{v}" for k, v in sorted(types.items())))
    check("BSplineSurface" in types, "flancos como superfícies B-spline (não malha)")
    check(not any("Mesh" in k or "Triang" in k for k in types), "sem faces trianguladas")
    bb = shape.BoundBox
    print(f"        caixa: X {bb.XMin:.3f}..{bb.XMax:.3f}  Y {bb.YMin:.3f}..{bb.YMax:.3f}  Z {bb.ZMin:.3f}..{bb.ZMax:.3f} mm")
    if meta.get("zLength"):
        check(abs(bb.ZLength - meta["zLength"]) < 1e-3, f"altura Z {bb.ZLength:.4f} = largura {meta['zLength']:.4f} mm")

    # importação com estrutura de montagem (nomes das peças)
    doc = App.newDocument("chk")
    Import.insert(path, doc.Name)
    labels = [o.Label for o in doc.Objects if hasattr(o, "Shape") and o.Shape.Solids]
    print("        objetos:", ", ".join(labels))
    for expected in meta.get("names", []):
        check(any(expected in l for l in labels), f"peça nomeada '{expected}'")
    App.closeDocument(doc.Name)

print(f"\n{'TUDO OK' if failures == 0 else f'{failures} FALHA(S)'}")
finish(0 if failures == 0 else 1)
