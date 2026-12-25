import { LocationType } from '@maintainly/contracts/enums';
import {
  InvalidLocationParentError,
  LocationNotEmptyError,
} from './errors';
import { Location, normalizeLocationCode } from './location';
import {
  assertCanDeleteLocation,
  assertValidParentType,
  buildLocationTree,
} from './location-hierarchy';

describe('Location hierarchy rules (AD-9)', () => {
  it('allows valid 4-level SITE -> BUILDING -> FLOOR -> ROOM nesting', () => {
    expect(() => assertValidParentType(LocationType.SITE, null)).not.toThrow();
    expect(() =>
      assertValidParentType(LocationType.BUILDING, LocationType.SITE),
    ).not.toThrow();
    expect(() =>
      assertValidParentType(LocationType.FLOOR, LocationType.BUILDING),
    ).not.toThrow();
    expect(() =>
      assertValidParentType(LocationType.ROOM, LocationType.FLOOR),
    ).not.toThrow();
  });

  it('rejects SITE with any parent', () => {
    expect(() =>
      assertValidParentType(LocationType.SITE, LocationType.SITE),
    ).toThrow(InvalidLocationParentError);
    expect(() =>
      assertValidParentType(LocationType.SITE, LocationType.BUILDING),
    ).toThrow(InvalidLocationParentError);
  });

  it('rejects skipped hierarchy levels like ROOM under SITE', () => {
    expect(() =>
      assertValidParentType(LocationType.ROOM, LocationType.SITE),
    ).toThrow(InvalidLocationParentError);
    expect(() =>
      assertValidParentType(LocationType.FLOOR, LocationType.SITE),
    ).toThrow(InvalidLocationParentError);
    expect(() => assertValidParentType(LocationType.BUILDING, null)).toThrow(
      InvalidLocationParentError,
    );
  });

  it('allows deleting a leaf location with zero dependencies', () => {
    expect(() =>
      assertCanDeleteLocation({ children: 0, assets: 0, workOrders: 0 }),
    ).not.toThrow();
  });

  it('rejects deleting a location with children, assets, or work orders', () => {
    expect(() =>
      assertCanDeleteLocation({ children: 1, assets: 0, workOrders: 0 }),
    ).toThrow(LocationNotEmptyError);
    expect(() =>
      assertCanDeleteLocation({ children: 0, assets: 2, workOrders: 0 }),
    ).toThrow(LocationNotEmptyError);
    expect(() =>
      assertCanDeleteLocation({ children: 0, assets: 0, workOrders: 3 }),
    ).toThrow(LocationNotEmptyError);
  });

  it('normalizes location codes by trimming and uppercasing', () => {
    expect(normalizeLocationCode('  hq-b1  ')).toBe('HQ-B1');
    expect(normalizeLocationCode('   ')).toBeNull();
    expect(normalizeLocationCode(null)).toBeNull();
  });

  it('builds a nested sorted tree from flat locations', () => {
    const site = new Location({
      id: 's1',
      parentId: null,
      type: LocationType.SITE,
      name: 'Alpha Site',
      code: 'ALPHA',
    });
    const b2 = new Location({
      id: 'b2',
      parentId: 's1',
      type: LocationType.BUILDING,
      name: 'Building B',
      code: 'B',
    });
    const b1 = new Location({
      id: 'b1',
      parentId: 's1',
      type: LocationType.BUILDING,
      name: 'Building A',
      code: 'A',
    });
    const f1 = new Location({
      id: 'f1',
      parentId: 'b1',
      type: LocationType.FLOOR,
      name: 'Floor 1',
      code: 'A-1',
    });
    const r1 = new Location({
      id: 'r1',
      parentId: 'f1',
      type: LocationType.ROOM,
      name: 'Mechanical Room',
      code: 'A-101',
    });

    const tree = buildLocationTree([r1, b2, site, f1, b1]);
    expect(tree).toHaveLength(1);
    expect(tree[0]?.name).toBe('Alpha Site');
    expect(tree[0]?.children.map((c) => c.name)).toEqual(['Building A', 'Building B']);
    expect(tree[0]?.children[0]?.children[0]?.name).toBe('Floor 1');
    expect(tree[0]?.children[0]?.children[0]?.children[0]?.name).toBe('Mechanical Room');
  });
});
