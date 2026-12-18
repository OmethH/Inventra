import { describe, expect, it } from 'vitest'
import { audienceFor, myAudience } from './notify'

describe('audienceFor', () => {
  it('maps recipients to keys, drops Scrap, dedupes', () => {
    expect(
      audienceFor(['admin', 'location_manager', 'technician'], {
        locationIds: ['b1', 'scrap', 'b1'],
        assigneeId: 'tech1',
      }),
    ).toEqual(['admin', 'super_admin', 'b1', 'tech1'])
  })
  it('skips the technician when nobody is assigned', () => {
    expect(audienceFor(['technician'], { locationIds: [], assigneeId: null })).toEqual([])
  })
  it('a manager matches their locations; others only by role and id', () => {
    expect(myAudience('u', ['location_manager'], ['b1'])).toEqual(['u', 'location_manager', 'b1'])
    expect(myAudience('u', ['technician'], ['b1'])).toEqual(['u', 'technician'])
  })
})
