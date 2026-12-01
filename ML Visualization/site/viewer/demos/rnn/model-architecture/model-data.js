// Generated from the local RNN demo reference; no framework imports.
window.MODEL_ATLAS = {
  "schemaVersion": 1,
  "repo": "rnn_demo",
  "label": "Simple RNN",
  "title": "RNN · Shared state over time",
  "subtitle": "Sequence → Shared recurrent cell → Final-state readout",
  "description": "Source-backed teaching demo: explicit time steps with one shared recurrent parameter band.",
  "note": "Batch size 2 belongs to this input example, not a model limit. Word vectors in example_inputs.py are hand-authored teaching embeddings, not pretrained or learned.",
  "boundary": "Learning demo, not a business model or deployed training architecture. No loss or Serving registration is implemented.",
  "metrics": [],
  "groups": [
    {
      "id": "cell",
      "title": "RNN · Time moves left to right",
      "shape": "X [2,5,4] → h_5 [2,8]",
      "kind": "backbone",
      "sub": "Batch size 2 · the cat sat on grass / a dog ran back home",
      "description": "Read the token positions from left to right. Each position has its own input concat and hidden state; all positions reference the one W and b in the long parameter band. The blue arrow carries h_t into the hidden columns of the next [x_(t+1) | h_t] concat. Each sentence occupies one batch row. example_inputs.py maps each pre-tokenized word to a fixed teaching vector; source.py processes those numeric vectors.",
      "analogy": "",
      "caution": "",
      "sources": [
        {
          "p": "source.py",
          "lines": "L19-L31"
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
          "[12,8]"
        ],
        [
          "Bias",
          "[8]"
        ],
        [
          "Parameter identity",
          "cell.kernel / cell.bias"
        ],
        [
          "Concat order",
          "x_t · h_(t-1)"
        ],
        [
          "State feedback",
          "h_t becomes h_(t-1) at the next time step"
        ],
        [
          "Initial state",
          "h_0 = zeros [2,8]"
        ],
        [
          "Readout",
          "Only h_5, after all 5 steps"
        ],
        [
          "Input sequence",
          "[2,5,4]"
        ],
        [
          "Batch size",
          "2"
        ],
        [
          "Axes",
          "Batch / Time / Input dimensions"
        ],
        [
          "Current input",
          "x_t = X[:,t-1,:]"
        ],
        [
          "Word vectors",
          "Hand-authored teaching embeddings from example_inputs.py; not pretrained or learned"
        ],
        [
          "Equation",
          "h_t = tanh([x_t | h_(t-1)] W + b)"
        ],
        [
          "Activation",
          "tanh adds nonlinearity and keeps hidden-state values between -1 and 1"
        ],
        [
          "Gradient caveat",
          "tanh'(z) = 1 - tanh(z)^2; saturation can make gradients vanish. Bounded h does not guarantee bounded gradients."
        ]
      ],
      "tensors": [
        {
          "label": "Input X",
          "role": "input",
          "shape": [
            2,
            12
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
            12,
            8
          ],
          "axes": [
            "Input dimensions",
            "Output dimensions"
          ]
        },
        {
          "label": "Bias b",
          "role": "bias",
          "shape": [
            1,
            8
          ],
          "axes": [
            "Broadcast row",
            "Output dimensions"
          ]
        },
        {
          "label": "Output Y",
          "role": "output",
          "shape": [
            2,
            8
          ],
          "axes": [
            "Samples",
            "Output dimensions"
          ]
        }
      ],
      "recurrentCell": {
        "inputDim": 4,
        "hiddenDim": 8,
        "timeSteps": 5,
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
            "sat",
            "on",
            "grass"
          ],
          [
            "a",
            "dog",
            "ran",
            "back",
            "home"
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
        }
      }
    },
    {
      "id": "readout",
      "title": "Final-state readout",
      "shape": "Prediction [2,2]",
      "kind": "head",
      "sub": "",
      "description": "",
      "analogy": "",
      "caution": "",
      "sources": [
        {
          "p": "source.py",
          "lines": "L34-L58"
        }
      ],
      "children": [
        {
          "id": "readout.affine",
          "title": "Readout affine",
          "shape": "8 → 2",
          "kind": "backbone",
          "sub": "",
          "description": "",
          "analogy": "",
          "caution": "",
          "sources": [
            {
              "p": "source.py",
              "lines": "L34-L58"
            }
          ],
          "children": [],
          "semanticRole": "operation",
          "parameterRefs": [
            "parameters.readout"
          ],
          "facts": [
            [
              "Kernel",
              "[8,2]"
            ],
            [
              "Bias",
              "[2]"
            ],
            [
              "Parameter identity",
              "output_kernel / output_bias"
            ]
          ],
          "tensors": [
            {
              "label": "Input X",
              "role": "input",
              "shape": [
                2,
                8
              ],
              "axes": [
                "Samples",
                "Input dimensions"
              ]
            },
            {
              "label": "Readout W",
              "role": "weight",
              "shape": [
                8,
                2
              ],
              "axes": [
                "Input dimensions",
                "Output dimensions"
              ]
            },
            {
              "label": "Bias b",
              "role": "bias",
              "shape": [
                1,
                2
              ],
              "axes": [
                "Broadcast row",
                "Output dimensions"
              ]
            },
            {
              "label": "Output Y",
              "role": "output",
              "shape": [
                2,
                2
              ],
              "axes": [
                "Samples",
                "Output dimensions"
              ]
            }
          ]
        },
        {
          "id": "readout.prediction",
          "title": "Prediction",
          "shape": "[2,2]",
          "kind": "head",
          "sub": "",
          "description": "Linear output from the final state only. No Softmax, loss, or training loop is defined in this demo.",
          "analogy": "",
          "caution": "",
          "sources": [
            {
              "p": "source.py",
              "lines": "L34-L58"
            }
          ],
          "children": [],
          "semanticRole": "output",
          "tensors": [
            {
              "label": "Prediction",
              "role": "output",
              "shape": [
                2,
                2
              ],
              "axes": [
                "Sentences",
                "Output dimensions"
              ]
            }
          ]
        }
      ],
      "semanticRole": "output"
    }
  ],
  "parameters": [
    {
      "id": "parameters.cell",
      "title": "Shared cell W + b",
      "shape": "[12,8] + [8]",
      "kind": "backbone",
      "sub": "",
      "description": "One kernel and bias used at every time step. W_x and W_h are slices of this same kernel.",
      "analogy": "",
      "caution": "",
      "sources": [
        {
          "p": "source.py",
          "lines": "L19-L31"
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
            12,
            8
          ],
          "axes": [
            "Input plus state",
            "Hidden dimensions"
          ]
        },
        {
          "label": "Cell bias",
          "role": "bias",
          "shape": [
            1,
            8
          ],
          "axes": [
            "Broadcast row",
            "Hidden dimensions"
          ]
        }
      ],
      "facts": [
        [
          "Parameter identity",
          "cell.kernel / cell.bias"
        ],
        [
          "W_x",
          "First 4 rows: [4,8]"
        ],
        [
          "W_h",
          "Remaining 8 rows: [8,8]"
        ]
      ]
    },
    {
      "id": "parameters.readout",
      "title": "Readout W + b",
      "shape": "[8,2] + [2]",
      "kind": "backbone",
      "sub": "",
      "description": "",
      "analogy": "",
      "caution": "",
      "sources": [
        {
          "p": "source.py",
          "lines": "L34-L58"
        }
      ],
      "children": [],
      "semanticRole": "parameter",
      "parameterType": "dense",
      "facts": [
        [
          "Parameter identity",
          "output_kernel / output_bias"
        ]
      ],
      "tensors": [
        {
          "label": "Readout kernel",
          "role": "weight",
          "shape": [
            8,
            2
          ],
          "axes": [
            "Hidden dimensions",
            "Output dimensions"
          ]
        },
        {
          "label": "Readout bias",
          "role": "bias",
          "shape": [
            1,
            2
          ],
          "axes": [
            "Broadcast row",
            "Output dimensions"
          ]
        }
      ]
    }
  ],
  "training": [],
  "edges": [
    {
      "from": "cell",
      "to": "readout.affine",
      "label": "Only h_5 · After 5 steps"
    },
    {
      "from": "readout.affine",
      "to": "readout.prediction",
      "label": ""
    }
  ],
  "layout": {
    "stages": [
      [
        "cell"
      ],
      [
        "readout"
      ]
    ]
  },
  "view": {
    "expanded": [],
    "focus": "cell",
    "training": false,
    "batchSizes": [
      1,
      2
    ]
  }
};
