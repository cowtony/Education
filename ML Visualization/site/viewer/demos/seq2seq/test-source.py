"""Check context transfer, teacher-forcing shift, independent parameters and EOS stopping."""
import copy
import unittest
from source import Seq2Seq, SOURCE, TARGET, VOCAB, HIDDEN_DIM


class TestSeq2Seq(unittest.TestCase):
    def test_teacher_forcing(self):
        m = Seq2Seq()
        before = copy.deepcopy(m.__dict__)
        r = m.forward()
        self.assertEqual(r['decoder_initial'], list(r['encoder'][-1]))
        self.assertEqual([s['input'] for s in r['decoder']], ['<BOS>'] + TARGET[:-1])
        self.assertEqual(len(r['encoder']), 3)
        self.assertEqual(len(r['decoder']), 4)
        self.assertIsNot(m.encoder.w, m.decoder.w)
        self.assertNotEqual(m.encoder.w, m.decoder.w)
        for s in r['decoder']:
            self.assertAlmostEqual(sum(s['probabilities']), 1.)
            self.assertEqual([len(a) for a in s['state']], [HIDDEN_DIM, HIDDEN_DIM])
        self.assertEqual(m.encoder.w, before['encoder'].w)
        self.assertEqual(m.decoder.w, before['decoder'].w)
        changed = m.forward(targets=TARGET[:-1] + ['le'])
        self.assertEqual(changed['decoder'], r['decoder'], 'Current label is not a current-step input')

    def test_generation(self):
        m = Seq2Seq()
        r = m.forward(generation=True)
        self.assertEqual(r['decoder'][0]['input'], '<BOS>')
        for previous, current in zip(r['decoder'], r['decoder'][1:]):
            self.assertEqual(current['input'], previous['predicted'])
        m.output_b[VOCAB.index('<EOS>')] = 100
        self.assertEqual(len(m.forward(generation=True)['decoder']), 1)
        self.assertNotEqual(m.encode(SOURCE)[-1], m.encode(SOURCE[::-1])[-1])


if __name__ == '__main__':
    unittest.main()
