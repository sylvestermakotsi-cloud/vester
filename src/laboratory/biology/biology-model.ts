export type MicroscopeMagnification = 40 | 100 | 400

const objectiveMagnification: Record<MicroscopeMagnification, number> = {
  40: 4,
  100: 10,
  400: 40,
}

export function calculateMicroscopeFieldOfView(
  totalMagnification: MicroscopeMagnification,
  eyepieceFieldNumber = 18,
) {
  if (!Number.isFinite(eyepieceFieldNumber) || eyepieceFieldNumber <= 0) {
    throw new RangeError('Eyepiece field number must be positive and finite.')
  }
  return eyepieceFieldNumber / objectiveMagnification[totalMagnification]
}
