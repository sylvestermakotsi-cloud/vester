const validatePositive = (value, label) => {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} must be a positive finite number.`)
  }
}

const validateNonNegative = (value, label) => {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative finite number.`)
  }
}

export function calculateStrongAcidBasePH(acidMolarity, acidVolumeMl, baseMolarity, baseVolumeMl) {
  validatePositive(acidMolarity, 'Acid concentration')
  validatePositive(acidVolumeMl, 'Acid volume')
  validatePositive(baseMolarity, 'Base concentration')
  validateNonNegative(baseVolumeMl, 'Base volume')

  const acidMoles = acidMolarity * acidVolumeMl / 1000
  const baseMoles = baseMolarity * baseVolumeMl / 1000
  const totalLitres = (acidVolumeMl + baseVolumeMl) / 1000
  const excessMoles = acidMoles - baseMoles

  if (Math.abs(excessMoles) < 1e-12) return 7
  if (excessMoles > 0) return -Math.log10(excessMoles / totalLitres)
  return 14 + Math.log10(-excessMoles / totalLitres)
}

export function calculateStrongMonoproticAcidConcentration(baseMolarity, baseVolumeMl, acidVolumeMl) {
  validatePositive(baseMolarity, 'Base concentration')
  validatePositive(baseVolumeMl, 'Base volume')
  validatePositive(acidVolumeMl, 'Acid volume')

  return baseMolarity * baseVolumeMl / acidVolumeMl
}
