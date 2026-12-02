"""Check this teaching demo's diagram and its trusted, pure-Python reference."""
import ast
import copy
import importlib.util
import json
from pathlib import Path
import subprocess

HERE = Path(__file__).resolve().parent
tree = ast.parse((HERE / "source.py").read_text())
config = {node.targets[0].id: ast.literal_eval(node.value) for node in tree.body
          if isinstance(node, ast.Assign)}
input_tree = ast.parse((HERE / "example_inputs.py").read_text())
inputs = {node.targets[0].id: ast.literal_eval(node.value) for node in input_tree.body
          if isinstance(node, ast.Assign)}


def check(model):
    nodes = {}

    def visit(node):
        assert node["id"] not in nodes
        nodes[node["id"]] = node
        for child in node["children"]:
            visit(child)

    for root in model["groups"] + model["parameters"]:
        visit(root)
    d, h, o = (config[name] for name in ("INPUT_DIM", "HIDDEN_DIM", "OUTPUT_DIM"))
    batch, t = len(inputs["SIMPLE_TOKEN_SEQUENCES"]), len(inputs["SIMPLE_TOKEN_SEQUENCES"][0])
    assert batch == 2
    assert t == 5
    links = {(edge["from"], edge["to"]) for edge in model["edges"]}
    assert not model["training"]
    assert dict(nodes["cell"]["facts"])["Input sequence"] == f"[{batch},{t},{d}]"
    assert dict(nodes["cell"]["facts"])["Current input"] == "x_t = X[:,t-1,:]"
    assert set(node["id"] for node in model["parameters"]) == {"parameters.cell", "parameters.readout"}
    assert all(node["semanticRole"] == "parameter" and node["parameterType"] == "dense" for node in model["parameters"])
    assert not any(endpoint.startswith("parameters.") for edge in links for endpoint in edge)
    assert [node["id"] for node in model["groups"]] == ["cell", "readout"]
    affine = nodes["cell"]
    assert affine["children"] == []
    assert affine["recurrentCell"] == dict(inputDim=d, hiddenDim=h, timeSteps=t, activation="tanh",
                                          initialState="zeros", feedback="next-time-step",
                                          parameter="parameters.cell", timeDirection="left-to-right",
                                          batchSize=batch, tokenSequences=inputs["SIMPLE_TOKEN_SEQUENCES"],
                                          tokenEmbeddings=inputs["TOKEN_VECTORS"])
    assert affine["parameterRefs"] == ["parameters.cell"]
    assert dict(affine["facts"])["Parameter identity"] == "cell.kernel / cell.bias"
    assert dict(affine["facts"])["Concat order"] == "x_t · h_(t-1)"
    assert dict(affine["facts"])["Initial state"] == f"h_0 = zeros [{batch},{h}]"
    assert [tensor["shape"] for tensor in affine["tensors"]] == [
        [batch, d + h], [d + h, h], [1, h], [batch, h]]
    assert links == {("cell", "readout.affine"), ("readout.affine", "readout.prediction")}
    assert next(edge for edge in model["edges"] if edge["from"] == "cell")["label"] == f"Only h_{t} · After {t} steps"
    assert [tensor["shape"] for tensor in nodes["readout.affine"]["tensors"]] == [
        [batch, h], [h, o], [1, o], [batch, o]]
    assert nodes["readout.prediction"]["shape"] == f"[{batch},{o}]"
    assert nodes["readout.prediction"]["tensors"][0]["shape"] == [batch, o]
    assert nodes["readout.prediction"]["semanticRole"] == "output"
    assert nodes["readout.affine"]["parameterRefs"] == ["parameters.readout"]
    assert all("activation" not in node for node in nodes.values()), "The demo has no invented Softmax/ReLU operator"
    for node in nodes.values():
        for ref in node["sources"]:
            assert ref["p"] in ("source.py", "example_inputs.py")
            first, last = map(int, ref["lines"].replace("L", "").split("-"))
            assert 1 <= first <= last <= len((HERE / ref["p"]).read_text().splitlines())
    cell = next(node for node in tree.body if isinstance(node, ast.ClassDef) and node.name == "RecurrentCell")
    step = next(node for node in cell.body if isinstance(node, ast.FunctionDef) and node.name == "step")
    assert "x + h" in ast.unparse(step)
    assert "matmul(joined, self.kernel)" in ast.unparse(step)
    assert "math.tanh(value)" in ast.unparse(step)
    rnn = next(node for node in tree.body if isinstance(node, ast.ClassDef) and node.name == "DemoRNN")
    forward = next(node for node in rnn.body if isinstance(node, ast.FunctionDef) and node.name == "forward")
    loop = next(node for node in forward.body if isinstance(node, ast.For))
    assert ast.unparse(loop.iter) == "range(self.time_steps)"
    assert "self.cell.step(inputs, hidden)" in ast.unparse(loop)
    assert not any(isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and
                   node.func.id == "RecurrentCell" for node in ast.walk(loop))
    return nodes


def numerical_check():
    spec = importlib.util.spec_from_file_location("rnn_demo_reference", HERE / "source.py")
    reference = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(reference)
    d, h, o = (config[name] for name in ("INPUT_DIM", "HIDDEN_DIM", "OUTPUT_DIM"))
    t = len(inputs["SIMPLE_TOKEN_SEQUENCES"][0])
    model = reference.DemoRNN(time_steps=t)
    for invalid in (0, -1, 1.5, True):
        try:
            reference.DemoRNN(time_steps=invalid)
        except ValueError:
            pass
        else:
            raise AssertionError("Accepted invalid sequence length")
    assert len(model.cell.kernel) == d + h
    assert all(len(row) == h for row in model.cell.kernel)
    parameters = copy.deepcopy((model.cell.kernel, model.cell.bias, model.output_kernel, model.output_bias))
    sequence = [[[0.05 * (position + index + 1) for index in range(d)] for position in range(t)],
                [[0.0] * d for _ in range(t)]]
    result = model.forward(sequence)
    assert len(result["states"]) == t + 1 and all(len(state) == 2 for state in result["states"])
    assert result["states"][0] == [[0.0] * h for _ in sequence]
    assert all(len(row) == o for row in result["prediction"])
    for position in range(t):
        x, previous, state = sequence[0][position], result["states"][position][0], result["states"][position + 1][0]
        expected = [reference.math.tanh(sum((x + previous)[k] * model.cell.kernel[k][j]
                                          for k in range(d + h)) + model.cell.bias[j]) for j in range(h)]
        assert state == expected
    assert result["prediction"][1] == [0.0] * o
    for index, row in enumerate(sequence):
        assert model.forward([row])["prediction"][0] == result["prediction"][index]
    assert parameters == (model.cell.kernel, model.cell.bias, model.output_kernel, model.output_bias)
    changed = copy.deepcopy(sequence)
    changed[0][0][0] += 1.0
    assert model.forward(changed)["states"][-1][0] != result["states"][-1][0], "The final state carries earlier input"

    fixture_spec = importlib.util.spec_from_file_location("rnn_example_inputs", HERE / "example_inputs.py")
    fixture = importlib.util.module_from_spec(fixture_spec)
    fixture_spec.loader.exec_module(fixture)
    sentences = fixture.SIMPLE_TOKEN_SEQUENCES
    sequence = fixture.embed(sentences)
    assert sentences == [["the", "cat", "sat", "on", "grass"], ["a", "dog", "ran", "back", "home"]]
    assert len(sequence) == 2
    output = model.forward(sequence)
    for row, sentence in enumerate(sentences):
        for time, word in enumerate(sentence):
            assert sequence[row][time] == inputs["TOKEN_VECTORS"][word]
            assert len(sequence[row][time]) == d
            joined = sequence[row][time] + output["states"][time][row]
            expected = [reference.math.tanh(sum(joined[k] * model.cell.kernel[k][j]
                                              for k in range(d + h)) + model.cell.bias[j]) for j in range(h)]
            assert output["states"][time + 1][row] == expected
        assert model.forward([sequence[row]])["prediction"][0] == output["prediction"][row]
    swapped = model.forward(sequence[::-1])
    assert swapped["prediction"] == output["prediction"][::-1]
    assert fixture.embed([["the"] * t])[0] == [inputs["TOKEN_VECTORS"]["the"]] * t
    changed_last = copy.deepcopy(sequence)
    changed_last[0][-1][0] += 1.0
    changed_output = model.forward(changed_last)
    assert changed_output["states"][:-1] == output["states"][:-1], "Future input cannot change earlier hidden states"
    assert changed_output["states"][-1][0] != output["states"][-1][0], "The fifth word contributes to h_5"
    sequence[1][0][0] += 1
    assert model.forward(sequence)["prediction"][0] == output["prediction"][0], "One sentence cannot change the other sentence's state"
    assert fixture.embed()[1][0] == inputs["TOKEN_VECTORS"]["a"], "Embedding lookup returns rows without mutating the table"
    assert parameters == (model.cell.kernel, model.cell.bias, model.output_kernel, model.output_bias)


def main():
    code = "const {readModel}=require('./validate.cjs');console.log(JSON.stringify(readModel(process.argv[1])));"
    raw = subprocess.check_output(["node", "-e", code, str(HERE / "model-architecture")],
                                  cwd=HERE.parents[1], text=True)
    model = json.loads(raw)
    check(model)
    for mutation in ("feedback", "shared_weights", "bias_broadcast", "readout", "parameter_reference",
                     "time_slice", "repeat_count", "time_direction", "batch", "token_mapping", "sentence_rows"):
        altered = copy.deepcopy(model)
        nodes = check(altered)
        if mutation == "feedback":
            nodes["cell"]["recurrentCell"]["feedback"] = "same-time-step"
        elif mutation == "shared_weights":
            dict_node = nodes["cell"]
            next(pair for pair in dict_node["facts"] if pair[0] == "Parameter identity")[1] = "independent kernel"
        elif mutation == "bias_broadcast":
            nodes["cell"]["tensors"][2]["shape"][0] = "B"
        elif mutation == "parameter_reference":
            nodes["cell"]["parameterRefs"] = ["parameters.readout"]
        elif mutation == "time_slice":
            next(pair for pair in nodes["cell"]["facts"] if pair[0] == "Current input")[1] = "X[:,0,:]"
        elif mutation == "repeat_count":
            nodes["cell"]["recurrentCell"]["timeSteps"] += 1
        elif mutation == "time_direction":
            nodes["cell"]["recurrentCell"]["timeDirection"] = "right-to-left"
        elif mutation == "batch":
            nodes["cell"]["recurrentCell"]["batchSize"] = 4
        elif mutation == "token_mapping":
            nodes["cell"]["recurrentCell"]["tokenEmbeddings"]["cat"][0] += 1
        elif mutation == "sentence_rows":
            nodes["cell"]["recurrentCell"]["tokenSequences"].reverse()
        else:
            next(edge for edge in altered["edges"] if edge["from"] == "cell")["label"] = "Every hidden state"
        try:
            check(altered)
        except AssertionError:
            continue
        raise AssertionError("Accepted incorrect demo: " + mutation)
    numerical_check()
    print("PASS five-step RNN: complete sentence rows, exact word-vector lookup, per-step concat/affine/tanh, final-word causality, independent states and eleven negative controls")


if __name__ == "__main__":
    main()
