"""Generate the RNN demo from its local reference source without importing it."""
import argparse
import ast
import copy
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
SOURCE = ast.parse((HERE / "source.py").read_text())
CONFIG = {node.targets[0].id: ast.literal_eval(node.value) for node in SOURCE.body
          if isinstance(node, ast.Assign)}
INPUT_SOURCE = ast.parse((HERE / "example_inputs.py").read_text())
INPUTS = {node.targets[0].id: ast.literal_eval(node.value) for node in INPUT_SOURCE.body
          if isinstance(node, ast.Assign)}


def refs(name):
    owner = next(node for node in SOURCE.body if isinstance(node, (ast.ClassDef, ast.FunctionDef))
                 and node.name == name)
    return [{"p": "source.py", "lines": f"L{owner.lineno}-L{owner.end_lineno}"}]


def node(id_, title, shape, owner, **extra):
    result = dict(id=id_, title=title, shape=shape, kind="backbone", sub="", description="",
                  analogy="", caution="", sources=refs(owner), children=[], semanticRole="operation")
    result.update(extra)
    return result


def tensor(label, role, shape, axes):
    return dict(label=label, role=role, shape=shape, axes=axes)


def affine(id_, title, input_dim, output_dim, weight_name, bias_name, owner, batch="B"):
    return node(id_, title, f"{input_dim} → {output_dim}", owner,
                parameterRefs=["parameters.cell" if weight_name.startswith("cell") else "parameters.readout"],
                facts=[["Kernel", f"[{input_dim},{output_dim}]"],
                       ["Bias", f"[{output_dim}]"],
                       ["Parameter identity", weight_name + " / " + bias_name]],
                tensors=[
                    tensor("Input X", "input", [batch, input_dim], ["Samples", "Input dimensions"]),
                    tensor("Shared W" if weight_name.startswith("cell") else "Readout W", "weight",
                           [input_dim, output_dim], ["Input dimensions", "Output dimensions"]),
                    tensor("Bias b", "bias", [1, output_dim], ["Broadcast row", "Output dimensions"]),
                    tensor("Output Y", "output", [batch, output_dim], ["Samples", "Output dimensions"]),
                ])


def make(sentences=None):
    simple_example = sentences is None
    d, h, o = (CONFIG[name] for name in ("INPUT_DIM", "HIDDEN_DIM", "OUTPUT_DIM"))
    sentences = INPUTS["SIMPLE_TOKEN_SEQUENCES"] if sentences is None else sentences
    vectors, t = INPUTS["TOKEN_VECTORS"], len(sentences[0])
    batch = len(sentences)
    assert all(len(sentence) == t for sentence in sentences)
    assert all(len(vectors[word]) == d for sentence in sentences for word in sentence)
    edges = []

    def link(source, target, label="", **extra):
        edges.append(dict(from_=source, to=target, label=label, **extra))

    weights = [
                       node("parameters.cell", "Shared cell W + b", f"[{d + h},{h}] + [{h}]", "RecurrentCell",
                            semanticRole="parameter", parameterType="dense",
                            tensors=[tensor("Cell kernel", "weight", [d + h, h], ["Input plus state", "Hidden dimensions"]),
                                     tensor("Cell bias", "bias", [1, h], ["Broadcast row", "Hidden dimensions"])],
                            facts=[["Parameter identity", "cell.kernel / cell.bias"],
                                   ["W_x", f"First {d} rows: [{d},{h}]"],
                                   ["W_h", f"Remaining {h} rows: [{h},{h}]"]],
                            description="One kernel and bias used at every time step. W_x and W_h are slices of this same kernel."),
                       node("parameters.readout", "Readout W + b", f"[{h},{o}] + [{o}]", "DemoRNN",
                            semanticRole="parameter", parameterType="dense",
                            facts=[["Parameter identity", "output_kernel / output_bias"]],
                            tensors=[tensor("Readout kernel", "weight", [h, o], ["Hidden dimensions", "Output dimensions"]),
                                     tensor("Readout bias", "bias", [1, o], ["Broadcast row", "Output dimensions"])])
                   ]
    cell = affine("cell", "RNN · Time moves left to right", d + h, h, "cell.kernel", "cell.bias", "RecurrentCell", batch)
    cell["sub"] = f"Batch size {batch} · " + " / ".join(" ".join(sentence) for sentence in sentences)
    cell["recurrentCell"] = dict(inputDim=d, hiddenDim=h, timeSteps=t, activation="tanh",
                                 initialState="zeros", feedback="next-time-step",
                                 parameter="parameters.cell", timeDirection="left-to-right",
                                 batchSize=batch, tokenSequences=sentences, tokenEmbeddings=vectors)
    cell["shape"] = f"X [{batch},{t},{d}] → h_{t} [{batch},{h}]"
    cell["sources"].append({"p": "example_inputs.py", "lines": f"L1-L{INPUT_SOURCE.body[-1].end_lineno}"})
    cell["facts"].extend([["Concat order", "x_t · h_(t-1)"],
                          ["State feedback", "h_t becomes h_(t-1) at the next time step"],
                          ["Initial state", f"h_0 = zeros [{batch},{h}]"],
                          ["Readout", f"Only h_{t}, after all {t} steps"],
                          ["Input sequence", f"[{batch},{t},{d}]"],
                          ["Batch size", str(batch)],
                          ["Axes", "Batch / Time / Input dimensions"],
                          ["Current input", "x_t = X[:,t-1,:]"],
                          ["Word vectors", "Hand-authored teaching embeddings from example_inputs.py; not pretrained or learned"],
                          ["Equation", "h_t = tanh([x_t | h_(t-1)] W + b)"],
                          ["Activation", "tanh adds nonlinearity and keeps hidden-state values between -1 and 1"],
                          ["Gradient caveat", "tanh'(z) = 1 - tanh(z)^2; saturation can make gradients vanish. Bounded h does not guarantee bounded gradients."]])
    cell["description"] = ("Read the token positions from left to right. Each position has its own input concat and hidden "
                            "state; all positions reference the one W and b in the long parameter band. "
                            "The blue arrow carries h_t into the hidden columns of the next [x_(t+1) | h_t] concat. "
                            "Each sentence occupies one batch row. example_inputs.py maps each pre-tokenized word "
                            "to a fixed teaching vector; source.py processes those numeric vectors.")
    readout = node("readout", "Final-state readout", f"Prediction [{batch},{o}]", "DemoRNN", kind="head", semanticRole="output",
                   children=[
                       affine("readout.affine", "Readout affine", h, o, "output_kernel", "output_bias", "DemoRNN", batch),
                       node("readout.prediction", "Prediction", f"[{batch},{o}]", "DemoRNN", kind="head",
                            semanticRole="output",
                            tensors=[tensor("Prediction", "output", [batch, o], ["Sentences", "Output dimensions"])],
                            description="Linear output from the final state only. No Softmax, loss, or training loop is defined in this demo.")
                   ])
    link("cell", "readout.affine", f"Only h_{t} · After {t} steps")
    link("readout.affine", "readout.prediction")
    model = dict(schemaVersion=1, repo="rnn_demo", label="Simple RNN", title="RNN · Shared state over time",
                 subtitle="Sequence → Shared recurrent cell → Final-state readout",
                 description="Source-backed teaching demo: explicit time steps with one shared recurrent parameter band.",
                 note=f"Batch size {batch} belongs to this input example, not a model limit. Word vectors in example_inputs.py are hand-authored teaching embeddings, not pretrained or learned.",
                 boundary="Learning demo, not a business model or deployed training architecture. No loss or Serving registration is implemented.",
                 metrics=[], groups=[cell, readout], parameters=weights, training=[], edges=edges,
                 layout=dict(stages=[["cell"], ["readout"]]),
                 view=dict(expanded=[], focus="cell", training=False))
    if simple_example:
        model['view']['batchSizes'] = [1, 2]

    def normalize(value):
        if isinstance(value, dict):
            return {("from" if key == "from_" else key): normalize(item) for key, item in value.items()}
        if isinstance(value, list):
            return [normalize(item) for item in value]
        return value

    return normalize(model)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    content = "// Generated from the local RNN demo reference; no framework imports.\nwindow.MODEL_ATLAS = "
    content += json.dumps(make(), ensure_ascii=False, indent=2) + ";\n"
    path = HERE / "model-architecture" / "model-data.js"
    if args.check:
        assert path.read_text() == content, "RNN diagram differs from its generator"
    else:
        path.write_text(content)
    for name, model in make_lessons().items():
        lesson_content = "// Generated from the local recurrent teaching references.\nwindow.MODEL_ATLAS = "
        lesson_content += json.dumps(model, ensure_ascii=False, indent=2) + ";\n"
        lesson_path = HERE / name / "model-data.js"
        if args.check:
            assert lesson_path.read_text() == lesson_content, f"{name} lesson differs from its generator"
        else:
            lesson_path.parent.mkdir(exist_ok=True)
            lesson_path.write_text(lesson_content)
    print("PASS RNN demo generation" if args.check else "Generated RNN demo")


def make_lstm():
    model = copy.deepcopy(make(INPUTS["TOKEN_SEQUENCES"]))
    d, t, o = (CONFIG[name] for name in ("INPUT_DIM", "TIME_STEPS", "OUTPUT_DIM"))
    batch = len(INPUTS["TOKEN_SEQUENCES"])
    tree = ast.parse((HERE / "lstm_source.py").read_text())
    hidden_config = next(item for item in tree.body if isinstance(item, ast.Assign) and item.targets[0].id == "HIDDEN_DIM")
    h = ast.literal_eval(hidden_config.value)
    gate_order = next(ast.literal_eval(item.value) for item in tree.body
                      if isinstance(item, ast.Assign) and item.targets[0].id == "GATE_ORDER")
    def source_ref(owner):
        item = next(item for item in tree.body if isinstance(item, ast.ClassDef) and item.name == owner)
        return {"p": "lstm_source.py", "lines": f"L{item.lineno}-L{item.end_lineno}"}

    cell = model["groups"][0]
    cell.update(title="LSTM · Time moves left to right", shape=f"X [{batch},{t},{d}] → h_{t}, c_{t} [{batch},{h}]")
    cell["recurrentCell"].update(type="lstm", hiddenDim=h, gateOrder=list(gate_order), initialCellState="zeros")
    cell["tensors"][0]["shape"] = [batch, d + h]
    cell["tensors"][1]["shape"] = [d + h, 4 * h]
    cell["tensors"][2]["shape"] = [1, 4 * h]
    cell["tensors"][3].update(label="Packed gate logits z", shape=[batch, 4 * h])
    config_nodes = [item for item in SOURCE.body if isinstance(item, ast.Assign)]
    config_ref = {"p": "source.py", "lines": f"L{config_nodes[0].lineno}-L{config_nodes[-1].end_lineno}"}
    cell["sources"] = [source_ref("LSTMCell"), {"p":"lstm_source.py", "lines":f"L{hidden_config.lineno}"}, config_ref, cell["sources"][-1]]
    cell["tensors"][1]["axes"][1] = "Packed gates (f | i | g | o)"
    cell["tensors"][2]["axes"][1] = "Packed gates (f | i | g | o)"
    cell["tensors"][3]["axes"][1] = "Packed gates (f | i | g | o)"
    cell["facts"] = [["Kernel", f"[{d + h},{4 * h}]"], ["Bias", f"[{4 * h}]"],
                     ["Parameter identity", "cell.kernel / cell.bias"],
                     ["Packed columns", "f | i | g | o; distinct parameter slices, shared across time"],
                     ["Concat order", "x_t · h_(t-1); c_(t-1) is NOT concatenated"],
                     ["Gates", "Forget f, input i, output o use sigmoid; candidate g uses tanh"],
                     ["Memory update", "c_t = f_t ⊙ c_(t-1) + i_t ⊙ g_t"],
                     ["Hidden update", "h_t = o_t ⊙ tanh(c_t)"],
                     ["Initial states", f"h_0 = c_0 = zeros [{batch},{h}]"],
                     ["Gate shape", f"[{batch},{h}] each"], ["Readout", f"Only h_{t}, not c_{t}"],
                     ["Word vectors", "Same fixed teaching vectors as Simple RNN"],
                     ["Variant", "Vanilla LSTM; no peepholes or projection"]]
    cell["description"] = ("Two states travel through time. h_t joins the next token embedding; c_t travels "
                           "separately into the memory update. The packed W has four distinct column slices "
                           "W_f, W_i, W_g, W_o. The whole packed kernel and bias are reused at every time step. "
                           "Sigmoid gates scale values elementwise; they are not Softmax or hard switches.")
    parameter = model["parameters"][0]
    parameter.update(title="Shared LSTM W + b", shape=f"[{d + h},{4 * h}] + [{4 * h}]",
                     sources=[source_ref("LSTMCell")], facts=cell["facts"][:4],
                     description="Four distinct gate projections packed into one matrix; one identity reused across time.")
    parameter["tensors"][0]["shape"] = [d + h, 4 * h]
    parameter["tensors"][1]["shape"] = [1, 4 * h]
    parameter["tensors"][0]["axes"][1] = "Packed gates (f | i | g | o)"
    parameter["tensors"][1]["axes"][1] = "Packed gates (f | i | g | o)"
    def readout_refs(item):
        item["sources"] = [source_ref("DemoLSTM")]
        for child in item["children"]:
            readout_refs(child)
    model["groups"][1]["children"][0] = affine("readout.affine", "Readout affine", h, o,
                                               "output_kernel", "output_bias", "DemoRNN", batch)
    model["parameters"][1]["shape"] = f"[{h},{o}] + [{o}]"
    model["parameters"][1]["tensors"][0]["shape"] = [h, o]
    readout_refs(model["groups"][1])
    readout_refs(model["parameters"][1])
    model.update(label="LSTM Demo", title="LSTM · Hidden state and cell memory",
                 subtitle="Same tokens → Gated memory and hidden state → Final-state readout")
    return model


def make_network(lstm, bidirectional, stacked):
    model = copy.deepcopy(make(INPUTS["TOKEN_SEQUENCES"]))
    d, h, t, o = (CONFIG[name] for name in ("INPUT_DIM", "HIDDEN_DIM", "TIME_STEPS", "OUTPUT_DIM"))
    batch = len(INPUTS["TOKEN_SEQUENCES"])
    tree = ast.parse((HERE / "network_source.py").read_text())
    config = {item.targets[0].id: ast.literal_eval(item.value) for item in tree.body if isinstance(item, ast.Assign)}
    directions = list(config["DIRECTION_ORDER"] if bidirectional else config["DIRECTION_ORDER"][:1])
    layers, packed = config["STACKED_LAYERS"] if stacked else 1, h * (4 if lstm else 1)
    def source_ref(owner):
        item = next(item for item in tree.body if isinstance(item, ast.ClassDef) and item.name == owner)
        return {"p": "network_source.py", "lines": f"L{item.lineno}-L{item.end_lineno}"}
    parameters, specifications = [], []
    for index in range(1, layers + 1):
        width = d if index == 1 else h * len(directions)
        banks = []
        for direction in directions:
            bank_id = f"layer{index}.{direction}"
            parameter_id = "parameters." + bank_id
            order = list(range(1, t + 1))
            if direction == "reverse":
                order.reverse()
            banks.append(dict(id=bank_id, direction=direction, parameter=parameter_id, traversal=order, finalTime=order[-1]))
            parameter = node(parameter_id, f"Layer {index} {direction} W + b", f"[{width + h},{packed}] + [{packed}]", "RecurrentCell",
                             semanticRole="parameter", parameterType="dense", sources=[source_ref("DirectionCell"), source_ref("DemoNetwork")],
                             tensors=[tensor("Kernel W", "weight", [width + h, packed], ["Layer input plus recurrent h", "Packed f/i/g/o" if lstm else "Hidden dimensions"]),
                                      tensor("Bias b", "bias", [1, packed], ["Broadcast row", "Projection dimensions"])],
                             facts=[["Identity", f"layers[{index - 1}]['{direction}'].kernel / bias"],
                                    ["Sharing", "Reused across time only; independent of every other layer and direction"],
                                    ["Layer input width", str(width)], ["Previous hidden width", str(h)]])
            parameters.append(parameter)
        specifications.append(dict(index=index, inputDim=width, outputDim=h * len(directions), directions=banks))
    cell = model["groups"][0]
    del cell["recurrentCell"]
    cell.pop("tensors")
    type_name = "LSTM" if lstm else "RNN"
    label = f"{layers}-layer {'bidirectional ' if bidirectional else ''}{type_name}"
    cell.update(title=label, shape=f"X [{batch},{t},{d}] → final context [{batch},{h * len(directions)}]",
                sources=[source_ref("DemoNetwork"), source_ref("DirectionCell"), cell["sources"][-1]],
                parameterRefs=[parameter["id"] for parameter in parameters],
                recurrentStack=dict(type="lstm" if lstm else "rnn", inputDim=d, hiddenDim=h, timeSteps=t, batchSize=batch,
                                    tokenSequences=INPUTS["TOKEN_SEQUENCES"], tokenEmbeddings=INPUTS["TOKEN_VECTORS"],
                                    layers=specifications, initialState="zeros", gateOrder=["f", "i", "g", "o"] if lstm else [],
                                    readout=dict(width=h * len(directions), sources=[dict(bank=bank["id"], time=bank["finalTime"])
                                                                                  for bank in specifications[-1]["directions"]])),
                description="Time stays aligned with the original token positions in both directions. Each layer/direction owns its own W and b, shared only across time. Every upper-layer input uses the lower-layer output at that same token position, not the lower layer's terminal context.",
                facts=[["Layers", str(layers)], ["Directions per layer", str(len(directions))],
                       ["Independent recurrent parameter sets", str(layers * len(directions))],
                       ["Per-position output", "Concat forward h_t then reverse h_t" if bidirectional else "Forward h_t"],
                       ["Upper-layer input", f"Same-position lower-layer output [{batch},{h * len(directions)}]"],
                       ["Final readout", f"Top-layer forward h_{t} + reverse h_1, concatenated" if bidirectional else f"Top-layer h_{t}"],
                       ["Initial states", "Zero for each direction in each layer"],
                       ["Reverse meaning", "Right-to-left forward computation, NOT gradient backpropagation"],
                       ["Use", "Full-sequence encoding; reverse states can see later tokens" if bidirectional else "Causal recurrent encoding"],
                       ["Cell memory", "c remains within its own layer and direction; only h goes up a layer" if lstm else "No separate c state"],
                       ["Scope", "Fixed teaching embeddings; no loss, optimizer, dropout, peepholes or projection"]])
    readout = model["groups"][1]
    readout["children"][0] = affine("readout.affine", "Readout affine", h * len(directions), o, "output_kernel", "output_bias", "DemoRNN", batch)
    readout["children"][1]["description"] = "Linear output from the top-layer terminal context. No Softmax, loss, or training loop is defined in this demo."
    def update_refs(item):
        item["sources"] = [source_ref("DemoNetwork")]
        for child in item["children"]:
            update_refs(child)
    update_refs(readout)
    output_parameter = model["parameters"][1]
    output_parameter["shape"] = f"[{h * len(directions)},{o}] + [{o}]"
    output_parameter["tensors"][0]["shape"][0] = h * len(directions)
    update_refs(output_parameter)
    model["parameters"] = parameters + [output_parameter]
    model["edges"][0]["label"] = "Top-layer terminal context" + (" · forward last + reverse first" if bidirectional else "")
    model.update(label=label, title=label, subtitle="Tokens → Independent direction cells → Same-position stacking → Terminal context")
    return model


def make_lessons():
    lstm = make_lstm()
    lstm.update(repo="lstm_demo", label="LSTM", title="LSTM · Keep, write, expose",
                subtitle="Focus: how gates update cell memory and expose hidden state")
    cell = lstm["groups"][0]
    b, h = cell["recurrentCell"]["batchSize"], cell["recurrentCell"]["hiddenDim"]
    cell["recurrentCell"]["presentation"] = "cell-focus"
    cell.update(title="LSTM · One shared cell update", sub="Keep old memory · Write a candidate · Expose hidden state",
                shape=f"h_(t-1), c_(t-1) → h_t, c_t [{b},{h}]")
    cell["facts"] = [fact for fact in cell["facts"] if fact[0] not in ("Readout", "Initial states", "Word vectors")]
    cell["facts"].append(["Previous states", "From the preceding step; zeros only at the start of a sequence"])
    cell["facts"].extend([["Exterior loops", "h_t and c_t become the previous-state inputs on the next call; not backward propagation"],
                          ["Input illustration", "Token lookup example t=2: cat / dog; fixed teaching vectors, not trained embeddings"],
                          ["Packed parameters", "W_f, W_i, W_g, W_o are distinct column slices computed together; three sigmoid gates and one tanh candidate"]])
    cell["description"] = "One shared LSTM update. Forget scales previous cell memory, input scales the candidate, and their sum forms c_t. The output gate exposes tanh(c_t) as h_t. Only x_t and previous h enter the packed affine projection; previous c follows its own memory path."
    # A cell lesson is not a sentence-level inference graph.
    lstm["groups"] = [cell]
    lstm["parameters"] = lstm["parameters"][:1]
    lstm["edges"] = []
    lstm["layout"] = dict(stages=[["cell"]])
    lstm["boundary"] = "One generic LSTM time step from lstm_source.py. The sequence loop and final readout are intentionally outside this lesson. No training is performed."
    lstm["view"]["flowHint"] = "One time step · Memory across the top · Gates below"
    lstm["view"]["collapsedRecurrent"] = ["cell"]
    lessons = {"lstm": lstm}
    for name, bidirectional, stacked, title, focus in [
        ("bidirectional", True, False, "Bidirectional RNN", "The same tokens, read in opposite directions"),
        ("stacked", False, True, "Stacked RNN", "Same-position outputs move up a layer"),
    ]:
        model = make_network(False, bidirectional, stacked)
        model.update(repo=name + "_rnn_demo", label=title, title=title, subtitle=focus)
        model["groups"][0]["recurrentStack"]["presentation"] = name
        model["groups"][0].update(title=title, sub=focus)
        model["view"]["flowHint"] = "Upward cell updates · Loops carry h to the next token's concat" if bidirectional else "Up: same-token layer outputs · Loops: previous state within each layer"
        lessons[name] = model
    return lessons


if __name__ == "__main__":
    main()
