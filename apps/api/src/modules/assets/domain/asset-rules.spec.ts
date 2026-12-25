import { AssetStatus } from '@maintainly/contracts/enums';
import { Asset, AssetType, Category, normalizeSerialNumber } from './asset';
import {
  DuplicateAssetSerialError,
  DuplicateAssetTypeNameError,
} from './errors';

describe('Asset domain rules (AD-9)', () => {
  const t0 = new Date('2026-01-01T00:00:00.000Z');
  const t1 = new Date('2026-01-02T00:00:00.000Z');

  it('defaults newly created assets to ACTIVE status', () => {
    const asset = new Asset({
      id: 'a1',
      name: 'Rooftop HVAC Unit 1',
      assetTypeId: 'at1',
      locationId: 'loc1',
      serialNumber: '  SN-1001  ',
      installDate: '2025-06-15',
      createdAt: t0,
      updatedAt: t0,
    });

    expect(asset.status).toBe(AssetStatus.ACTIVE);
    expect(asset.serialNumber).toBe('SN-1001');
  });

  it('retires an asset non-destructively while preserving identity and metadata', () => {
    const asset = new Asset({
      id: 'a1',
      name: 'Main Boiler',
      assetTypeId: 'at1',
      locationId: 'loc1',
      serialNumber: 'BLR-99',
      installDate: '2020-01-10',
      createdAt: t0,
      updatedAt: t0,
    });

    asset.retire(t1);

    expect(asset.status).toBe(AssetStatus.RETIRED);
    expect(asset.id).toBe('a1');
    expect(asset.serialNumber).toBe('BLR-99');
    expect(asset.updatedAt).toBe(t1);
  });

  it('updates asset fields and transitions status using injected time', () => {
    const asset = new Asset({
      id: 'a1',
      name: 'Chiller A',
      assetTypeId: 'at1',
      locationId: 'loc1',
      serialNumber: null,
      installDate: null,
      createdAt: t0,
      updatedAt: t0,
    });

    asset.update(
      {
        name: '  Chiller A (North) ',
        status: AssetStatus.UNDER_MAINTENANCE,
        serialNumber: '  CH-01 ',
      },
      t1,
    );

    expect(asset.name).toBe('Chiller A (North)');
    expect(asset.status).toBe(AssetStatus.UNDER_MAINTENANCE);
    expect(asset.serialNumber).toBe('CH-01');
    expect(asset.updatedAt).toBe(t1);
  });

  it('normalizes empty serial numbers to null', () => {
    expect(normalizeSerialNumber('   ')).toBeNull();
    expect(normalizeSerialNumber(undefined)).toBeNull();
    expect(normalizeSerialNumber('SN-42')).toBe('SN-42');
  });

  it('trims AssetType and Category names', () => {
    expect(new AssetType({ id: 't1', name: '  HVAC  ' }).toSnapshot()).toEqual({
      id: 't1',
      name: 'HVAC',
    });
    expect(new Category({ id: 'c1', name: '  Electrical ' }).toSnapshot()).toEqual({
      id: 'c1',
      name: 'Electrical',
    });
  });

  it('uses conflict error kind for duplicate serial and asset type name', () => {
    const serialErr = new DuplicateAssetSerialError('SN-1');
    const typeErr = new DuplicateAssetTypeNameError('HVAC');
    expect(serialErr.kind).toBe('conflict');
    expect(serialErr.code).toBe('DUPLICATE_ASSET_SERIAL');
    expect(typeErr.kind).toBe('conflict');
    expect(typeErr.code).toBe('DUPLICATE_ASSET_TYPE_NAME');
  });
});
