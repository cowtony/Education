"""Independent standard-library reference for GD, heavy-ball momentum, AdaGrad and Adam."""
import argparse
import json
import math


def run(method, rate=0.1, momentum=0.9, steps=5, start=None, curvature=None, beta1=0.9, beta2=0.999, epsilon=1e-8):
    weights = list(start if start is not None else [4.0, 2.0])
    curvature = list(curvature if curvature is not None else [1.0, 12.0])
    velocity, square_sum, first, second = ([0.0, 0.0] for _ in range(4))
    result = []
    for t in range(1, steps + 1):
        old = weights[:]
        gradients = [curvature[j] * old[j] for j in range(2)]
        previous = dict(u=velocity[:], G=square_sum[:], m=first[:], v=second[:])
        numerator, divisor = [], []
        corrected_first, corrected_second = [], []
        for j, grad in enumerate(gradients):
            if method == 'gd':
                direction, scale = grad, 1.0
            elif method == 'momentum':
                velocity[j] = momentum * velocity[j] + grad
                direction, scale = velocity[j], 1.0
            elif method == 'adagrad':
                square_sum[j] += grad ** 2
                direction, scale = grad, math.sqrt(square_sum[j]) + epsilon
            elif method == 'adam':
                first[j] = beta1 * first[j] + (1.0 - beta1) * grad
                second[j] = beta2 * second[j] + (1.0 - beta2) * grad ** 2
                m_hat = first[j] / (1.0 - beta1 ** t)
                v_hat = second[j] / (1.0 - beta2 ** t)
                corrected_first.append(m_hat)
                corrected_second.append(v_hat)
                direction, scale = m_hat, math.sqrt(v_hat) + epsilon
            else:
                raise ValueError(method)
            numerator.append(direction)
            divisor.append(scale)
        multiplier = [rate / scale for scale in divisor]
        delta = [-rate * numerator[j] / divisor[j] for j in range(2)]
        weights = [old[j] + delta[j] for j in range(2)]
        objective = lambda w: sum(curvature[j] * w[j] ** 2 / 2.0 for j in range(2))
        result.append(dict(t=t, method=method, before=old, g=gradients, previous=previous,
                           u=velocity[:], G=square_sum[:], m=first[:], v=second[:],
                           mHat=corrected_first or None, vHat=corrected_second or None,
                           direction=numerator, denominator=divisor, multiplier=multiplier,
                           delta=delta, after=weights[:], beforeLoss=objective(old), afterLoss=objective(weights)))
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cases', required=True, help='JSON array of explicit synthetic configurations')
    args = parser.parse_args()
    print(json.dumps([run(**case) for case in json.loads(args.cases)]))
