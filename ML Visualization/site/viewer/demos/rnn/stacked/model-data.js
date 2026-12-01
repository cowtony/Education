// Generated from the local recurrent teaching references.
window.MODEL_ATLAS = {
  "schemaVersion": 1,
  "repo": "stacked_rnn_demo",
  "label": "Stacked RNN",
  "title": "Stacked RNN",
  "subtitle": "Same-position outputs move up a layer",
  "description": "Source-backed teaching demo: explicit time steps with one shared recurrent parameter band.",
  "note": "Batch size 2 belongs to this input example, not a model limit. Word vectors in example_inputs.py are hand-authored teaching embeddings, not pretrained or learned.",
  "boundary": "Learning demo, not a business model or deployed training architecture. No loss or Serving registration is implemented.",
  "metrics": [],
  "groups": [
    {
      "id": "cell",
      "title": "Stacked RNN",
      "shape": "X [2,3,4] → final context [2,8]",
      "kind": "backbone",
      "sub": "Same-position outputs move up a layer",
      "description": "Time stays aligned with the original token positions in both directions. Each layer/direction owns its own W and b, shared only across time. Every upper-layer input uses the lower-layer output at that same token position, not the lower layer's terminal context.",
      "analogy": "",
      "caution": "",
      "sources": [
        {
          "p": "network_source.py",
          "lines": "L39-L82"
        },
        {
          "p": "network_source.py",
          "lines": "L12-L36"
        },
        {
          "p": "example_inputs.py",
          "lines": "L1-L27"
        }
      ],
      "children": [],
      "semanticRole": "operation",
      "parameterRefs": [
        "parameters.layer1.forward",
        "parameters.layer2.forward"
      ],
      "facts": [
        [
          "Layers",
          "2"
        ],
        [
          "Directions per layer",
          "1"
        ],
        [
          "Independent recurrent parameter sets",
          "2"
        ],
        [
          "Per-position output",
          "Forward h_t"
        ],
        [
          "Upper-layer input",
          "Same-position lower-layer output [2,8]"
        ],
        [
          "Final readout",
          "Top-layer h_3"
        ],
        [
          "Initial states",
          "Zero for each direction in each layer"
        ],
        [
          "Reverse meaning",
          "Right-to-left forward computation, NOT gradient backpropagation"
        ],
        [
          "Use",
          "Causal recurrent encoding"
        ],
        [
          "Cell memory",
          "No separate c state"
        ],
        [
          "Scope",
          "Fixed teaching embeddings; no loss, optimizer, dropout, peepholes or projection"
        ]
      ],
      "recurrentStack": {
        "type": "rnn",
        "inputDim": 4,
        "hiddenDim": 8,
        "timeSteps": 3,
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
        "layers": [
          {
            "index": 1,
            "inputDim": 4,
            "outputDim": 8,
            "directions": [
              {
                "id": "layer1.forward",
                "direction": "forward",
                "parameter": "parameters.layer1.forward",
                "traversal": [
                  1,
                  2,
                  3
                ],
                "finalTime": 3
              }
            ]
          },
          {
            "index": 2,
            "inputDim": 8,
            "outputDim": 8,
            "directions": [
              {
                "id": "layer2.forward",
                "direction": "forward",
                "parameter": "parameters.layer2.forward",
                "traversal": [
                  1,
                  2,
                  3
                ],
                "finalTime": 3
              }
            ]
          }
        ],
        "initialState": "zeros",
        "gateOrder": [],
        "readout": {
          "width": 8,
          "sources": [
            {
              "bank": "layer2.forward",
              "time": 3
            }
          ]
        },
        "presentation": "stacked"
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
          "p": "network_source.py",
          "lines": "L39-L82"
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
              "p": "network_source.py",
              "lines": "L39-L82"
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
          "description": "Linear output from the top-layer terminal context. No Softmax, loss, or training loop is defined in this demo.",
          "analogy": "",
          "caution": "",
          "sources": [
            {
              "p": "network_source.py",
              "lines": "L39-L82"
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
      "id": "parameters.layer1.forward",
      "title": "Layer 1 forward W + b",
      "shape": "[12,8] + [8]",
      "kind": "backbone",
      "sub": "",
      "description": "",
      "analogy": "",
      "caution": "",
      "sources": [
        {
          "p": "network_source.py",
          "lines": "L12-L36"
        },
        {
          "p": "network_source.py",
          "lines": "L39-L82"
        }
      ],
      "children": [],
      "semanticRole": "parameter",
      "parameterType": "dense",
      "tensors": [
        {
          "label": "Kernel W",
          "role": "weight",
          "shape": [
            12,
            8
          ],
          "axes": [
            "Layer input plus recurrent h",
            "Hidden dimensions"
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
            "Projection dimensions"
          ]
        }
      ],
      "facts": [
        [
          "Identity",
          "layers[0]['forward'].kernel / bias"
        ],
        [
          "Sharing",
          "Reused across time only; independent of every other layer and direction"
        ],
        [
          "Layer input width",
          "4"
        ],
        [
          "Previous hidden width",
          "8"
        ]
      ]
    },
    {
      "id": "parameters.layer2.forward",
      "title": "Layer 2 forward W + b",
      "shape": "[16,8] + [8]",
      "kind": "backbone",
      "sub": "",
      "description": "",
      "analogy": "",
      "caution": "",
      "sources": [
        {
          "p": "network_source.py",
          "lines": "L12-L36"
        },
        {
          "p": "network_source.py",
          "lines": "L39-L82"
        }
      ],
      "children": [],
      "semanticRole": "parameter",
      "parameterType": "dense",
      "tensors": [
        {
          "label": "Kernel W",
          "role": "weight",
          "shape": [
            16,
            8
          ],
          "axes": [
            "Layer input plus recurrent h",
            "Hidden dimensions"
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
            "Projection dimensions"
          ]
        }
      ],
      "facts": [
        [
          "Identity",
          "layers[1]['forward'].kernel / bias"
        ],
        [
          "Sharing",
          "Reused across time only; independent of every other layer and direction"
        ],
        [
          "Layer input width",
          "8"
        ],
        [
          "Previous hidden width",
          "8"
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
          "p": "network_source.py",
          "lines": "L39-L82"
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
      "label": "Top-layer terminal context"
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
    "flowHint": "Up: same-token layer outputs · Loops: previous state within each layer"
  }
};
