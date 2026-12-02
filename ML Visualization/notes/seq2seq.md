# Seq2Seq: Encode, Then Decode

[Open diagram](https://cowtony.github.io/Education/ml-visualization/viewer/demos/seq2seq/index.html)

![Seq2Seq](../site/previews/seq2seq.png)

Use this between LSTM and Attention. It introduces the original fixed-context
encoder-decoder baseline, not a Transformer or attention model.
Keep encoder on the left and decoder on the right, aligned at their state
rows. The context connection travels directly from the final encoder state
to the first decoder update. Both embedding layers stay below their own RNN.

- The final encoder h and c initialize the decoder. Encoder/decoder parameters
  are independent; each parameter set is shared only across its own time steps.
- Source and target embeddings are separate, below their recurrent frames.
  Source and output lengths can differ; the local fixture is three source
  words and four target tokens including EOS.
- Teacher forcing feeds the previous gold token, starting with BOS. The
  current label supervises the current distribution; it is not the current input.
- Generation chooses an output token and embeds it for the next step. EOS
  stops generation; the illustrated four steps are not a guaranteed length.
- Target words are explicitly gold labels. Generation uses predicted-token
  symbols, not made-up successful translations from the seeded random model.
- Only one final context crosses from encoder to decoder. Attention is the
  next lesson because it gives each decoder step access to encoder outputs.

`demos/seq2seq/source.py` is an untrained executable LSTM reference.
`test-source.py` checks state transfer, shifted labels, separate parameters,
generation feedback and EOS stopping. No GPU, trained model or optimizer is used.
