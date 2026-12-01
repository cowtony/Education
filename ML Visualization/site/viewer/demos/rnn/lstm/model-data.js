// Generated from the local recurrent teaching references.
window.MODEL_ATLAS = {
  "schemaVersion": 1,
  "repo": "lstm_demo",
  "label": "LSTM",
  "title": "LSTM · Keep, write, expose",
  "subtitle": "Focus: how gates update cell memory and expose hidden state",
  "description": "Source-backed teaching demo: explicit time steps with one shared recurrent parameter band.",
  "note": "Batch size 2 belongs to this input example, not a model limit. Word vectors in example_inputs.py are hand-authored teaching embeddings, not pretrained or learned.",
  "boundary": "One generic LSTM time step from lstm_source.py. The sequence loop and final readout are intentionally outside this lesson. No training is performed.",
  "metrics": [],
  "groups": [
    {
      "id": "cell",
      "title": "LSTM · One shared cell update",
      "shape": "h_(t-1), c_(t-1) → h_t, c_t [2,3]",
      "kind": "backbone",
      "sub": "Keep old memory · Write a candidate · Expose hidden state",
      "description": "One shared LSTM update. Forget scales previous cell memory, input scales the candidate, and their sum forms c_t. The output gate exposes tanh(c_t) as h_t. Only x_t and previous h enter the packed affine projection; previous c follows its own memory path.",
      "analogy": "",
      "caution": "",
      "sources": [
        {
          "p": "lstm_source.py",
          "lines": "L15-L40"
        },
        {
          "p": "lstm_source.py",
          "lines": "L7"
        },
        {
          "p": "source.py",
          "lines": "L5-L9"
        },
        {
          "p": "example_inputs.py",
          "lines": "L1-L27"
        }
      ],
      "children": [],
      "semanticRole": "operation",
      "parameterRefs": [
        "parameters.cell"
      ],
      "facts": [
        [
          "Kernel",
          "[7,12]"
        ],
        [
          "Bias",
          "[12]"
        ],
        [
          "Parameter identity",
          "cell.kernel / cell.bias"
        ],
        [
          "Packed columns",
          "f | i | g | o; distinct parameter slices, shared across time"
        ],
        [
          "Concat order",
          "x_t · h_(t-1); c_(t-1) is NOT concatenated"
        ],
        [
          "Gates",
          "Forget f, input i, output o use sigmoid; candidate g uses tanh"
        ],
        [
          "Memory update",
          "c_t = f_t ⊙ c_(t-1) + i_t ⊙ g_t"
        ],
        [
          "Hidden update",
          "h_t = o_t ⊙ tanh(c_t)"
        ],
        [
          "Gate shape",
          "[2,3] each"
        ],
        [
          "Variant",
          "Vanilla LSTM; no peepholes or projection"
        ],
        [
          "Previous states",
          "From the preceding step; zeros only at the start of a sequence"
        ],
        [
          "Exterior loops",
          "h_t and c_t become the previous-state inputs on the next call; not backward propagation"
        ],
        [
          "Input illustration",
          "Token lookup example t=2: cat / dog; fixed teaching vectors, not trained embeddings"
        ],
        [
          "Packed parameters",
          "W_f, W_i, W_g, W_o are distinct column slices computed together; three sigmoid gates and one tanh candidate"
        ]
      ],
      "tensors": [
        {
          "label": "Input X",
          "role": "input",
          "shape": [
            2,
            7
          ],
          "axes": [
            "Samples",
            "Input dimensions"
          ]
        },
        {
          "label": "Shared W",
          "role": "weight",
          "shape": [
            7,
            12
          ],
          "axes": [
            "Input dimensions",
            "Packed gates (f | i | g | o)"
          ]
        },
        {
          "label": "Bias b",
          "role": "bias",
          "shape": [
            1,
            12
          ],
          "axes": [
            "Broadcast row",
            "Packed gates (f | i | g | o)"
          ]
        },
        {
          "label": "Packed gate logits z",
          "role": "output",
          "shape": [
            2,
            12
          ],
          "axes": [
            "Samples",
            "Packed gates (f | i | g | o)"
          ]
        }
      ],
      "recurrentCell": {
        "inputDim": 4,
        "hiddenDim": 3,
        "timeSteps": 3,
        "activation": "tanh",
        "initialState": "zeros",
        "feedback": "next-time-step",
        "parameter": "parameters.cell",
        "timeDirection": "left-to-right",
        "batchSize": 2,
        "tokenSequences": [
          [
            "the",
            "cat",
            "sat"
          ],
          [
            "a",
            "dog",
            "ran"
          ]
        ],
        "tokenEmbeddings": {
          "the": [
            0.1,
            0.2,
            -0.1,
            0.05
          ],
          "cat": [
            0.3,
            -0.15,
            0.2,
            0.1
          ],
          "sat": [
            -0.2,
            0.25,
            0.15,
            -0.05
          ],
          "a": [
            -0.05,
            0.15,
            0.1,
            0.2
          ],
          "dog": [
            0.25,
            0.1,
            -0.2,
            0.15
          ],
          "ran": [
            0.05,
            -0.1,
            0.3,
            0.2
          ],
          "on": [
            0.15,
            -0.05,
            0.1,
            -0.2
          ],
          "grass": [
            -0.1,
            0.3,
            0.05,
            0.15
          ],
          "back": [
            0.2,
            -0.1,
            -0.05,
            0.1
          ],
          "home": [
            0.1,
            0.05,
            0.25,
            -0.15
          ]
        },
        "type": "lstm",
        "gateOrder": [
          "f",
          "i",
          "g",
          "o"
        ],
        "initialCellState": "zeros",
        "presentation": "cell-focus"
      }
    }
  ],
  "parameters": [
    {
      "id": "parameters.cell",
      "title": "Shared LSTM W + b",
      "shape": "[7,12] + [12]",
      "kind": "backbone",
      "sub": "",
      "description": "Four distinct gate projections packed into one matrix; one identity reused across time.",
      "analogy": "",
      "caution": "",
      "sources": [
        {
          "p": "lstm_source.py",
          "lines": "L15-L40"
        }
      ],
      "children": [],
      "semanticRole": "parameter",
      "parameterType": "dense",
      "tensors": [
        {
          "label": "Cell kernel",
          "role": "weight",
          "shape": [
            7,
            12
          ],
          "axes": [
            "Input plus state",
            "Packed gates (f | i | g | o)"
          ]
        },
        {
          "label": "Cell bias",
          "role": "bias",
          "shape": [
            1,
            12
          ],
          "axes": [
            "Broadcast row",
            "Packed gates (f | i | g | o)"
          ]
        }
      ],
      "facts": [
        [
          "Kernel",
          "[7,12]"
        ],
        [
          "Bias",
          "[12]"
        ],
        [
          "Parameter identity",
          "cell.kernel / cell.bias"
        ],
        [
          "Packed columns",
          "f | i | g | o; distinct parameter slices, shared across time"
        ]
      ]
    }
  ],
  "training": [],
  "edges": [],
  "layout": {
    "stages": [
      [
        "cell"
      ]
    ]
  },
  "view": {
    "expanded": [],
    "focus": "cell",
    "training": false,
    "flowHint": "One time step · Memory across the top · Gates below",
    "collapsedRecurrent": [
      "cell"
    ]
  }
};
