// Generated from the local recurrent teaching references.
window.MODEL_ATLAS = {
  "schemaVersion": 1,
  "repo": "bidirectional_rnn_demo",
  "label": "Bidirectional RNN",
  "title": "Bidirectional RNN",
  "subtitle": "The same tokens, read in opposite directions",
  "description": "Source-backed teaching demo: explicit time steps with one shared recurrent parameter band.",
  "note": "Batch size 2 belongs to this input example, not a model limit. Word vectors in example_inputs.py are hand-authored teaching embeddings, not pretrained or learned.",
  "boundary": "Learning demo, not a business model or deployed training architecture. No loss or Serving registration is implemented.",
  "metrics": [],
  "groups": [
    {
      "id": "cell",
      "title": "Bidirectional RNN",
      "shape": "X [2,3,4] → final context [2,16]",
      "kind": "backbone",
      "sub": "The same tokens, read in opposite directions",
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
        "parameters.layer1.reverse"
      ],
      "facts": [
        [
          "Layers",
          "1"
        ],
        [
          "Directions per layer",
          "2"
        ],
        [
          "Independent recurrent parameter sets",
          "2"
        ],
        [
          "Per-position output",
          "Concat forward h_t then reverse h_t"
        ],
        [
          "Upper-layer input",
          "Same-position lower-layer output [2,16]"
        ],
        [
          "Final readout",
          "Top-layer forward h_3 + reverse h_1, concatenated"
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
          "Full-sequence encoding; reverse states can see later tokens"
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
            "outputDim": 16,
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
              },
              {
                "id": "layer1.reverse",
                "direction": "reverse",
                "parameter": "parameters.layer1.reverse",
                "traversal": [
                  3,
                  2,
                  1
                ],
                "finalTime": 1
              }
            ]
          }
        ],
        "initialState": "zeros",
        "gateOrder": [],
        "readout": {
          "width": 16,
          "sources": [
            {
              "bank": "layer1.forward",
              "time": 3
            },
            {
              "bank": "layer1.reverse",
              "time": 1
            }
          ]
        },
        "presentation": "bidirectional"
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
          "shape": "16 → 2",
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
              "[16,2]"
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
                16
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
                16,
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
      "id": "parameters.layer1.reverse",
      "title": "Layer 1 reverse W + b",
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
          "layers[0]['reverse'].kernel / bias"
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
      "id": "parameters.readout",
      "title": "Readout W + b",
      "shape": "[16,2] + [2]",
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
            16,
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
      "label": "Top-layer terminal context · forward last + reverse first"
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
    "flowHint": "Upward cell updates · Loops carry h to the next token's concat"
  }
};
