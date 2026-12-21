import { describe, expect, it } from 'vitest'
import { proposeItem, proposeLocations } from './rules'

describe('migration mapping', () => {
  it('counts dumbbells, plates and kettlebells by weight, keeping variants apart', () => {
    expect(proposeItem('Dumbbells & Plates', 'Dumbbell 10 kg')).toMatchObject({
      mode: 'quantity',
      typeCode: 'DB',
      category: '10 kg',
    })
    expect(proposeItem('Dumbbells & Plates', 'Dumbbell 25 Lb')).toMatchObject({
      typeCode: 'DB',
      category: '25 lb',
    })
    expect(proposeItem('Dumbbells & Plates', 'Plate 10 kg Steel')).toMatchObject({
      typeCode: 'PL',
      category: '10 kg (steel)',
    })
    expect(proposeItem('Dumbbells & Plates', 'Kettle Bell 8 kg')).toMatchObject({
      typeCode: 'KB',
      category: '8 kg',
    })
    expect(proposeItem('Cardio Machines', 'Dumbbell 2 kg')).toMatchObject({
      mode: 'quantity',
      category: '2 kg',
    })
  })
  it('counts bars and handles by name', () => {
    expect(proposeItem('Gym Bar', ' Z  Bars ')).toMatchObject({
      mode: 'quantity',
      typeCode: 'BAR',
      category: 'Z Bars',
    })
  })
  it('tracks machines one by one, by old category, with a brand when the name starts with one', () => {
    expect(proposeItem('Cardio Machines', 'Life Fitness Treadmill')).toMatchObject({
      mode: 'individual',
      typeCode: 'CM',
      assetName: 'Life Fitness Treadmill',
      brand: 'Life Fitness',
    })
    expect(proposeItem('Signal Station', 'Chest Press Machine')).toMatchObject({
      typeCode: 'SS',
      brand: '',
    })
    expect(proposeItem('Something New', 'Mystery')).toMatchObject({ typeCode: 'OT' })
  })
  it('gives every location a unique code', () => {
    const r = proposeLocations([
      'Power World Kottawa',
      'Power World Kotahena',
      'Power World Ethul Kotte',
      'Power World Head Office',
      'PowerNex - Kohuwala',
    ])
    expect(r.map((x) => x.code)).toEqual(['KOT', 'KOTA', 'EK', 'HO', 'PK'])
    expect(new Set(r.map((x) => x.code)).size).toBe(r.length)
  })
})
