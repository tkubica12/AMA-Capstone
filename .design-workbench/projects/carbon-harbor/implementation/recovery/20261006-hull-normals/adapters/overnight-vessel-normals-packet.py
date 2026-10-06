from pathlib import Path

scratch = Path(__file__).parent
source = (scratch / "overnight-roof-lighting-packet.py").read_text()
source = source.replace("overnight-roof-lighting-01", "overnight-vessel-normals-01")
source = source.replace("overnight-roof-lighting-blind-01", "overnight-vessel-normals-blind-01")
before = '[("A", "seaward-high"), ("B", "control"), ("C", "seaward")]'
assert source.count(before) == 1
source = source.replace(before, '[("A", "control"), ("B", "hull-foredeck-normals"), ("C", "hull-normals")]')
before = '        ("installation-native", "installation-0-0-native.png", (500, 200, 1700, 1050), None),'
assert source.count(before) == 1
source = source.replace(before, before + '\n        ("vessel-native", "vessel-0-0-native.png", None, None),\n        ("bow-native", "story-0-0-native.png", (2420, 1480, 2930, 1840), None),')
source = source.replace("assert len(mapping) == 19", "assert len(mapping) == 25")
generated = scratch / "overnight-vessel-normals-packet-generated-01.py"
with generated.open("x") as stream:
    stream.write(source)
exec(compile(source, str(generated), "exec"))
