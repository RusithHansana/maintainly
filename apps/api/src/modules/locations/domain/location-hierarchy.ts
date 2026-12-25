import { LocationType } from '@maintainly/contracts/enums';
import {
  InvalidLocationParentError,
  LocationNotEmptyError,
  type LocationDependencies,
} from './errors';
import type { Location, LocationSnapshot } from './location';

export const EXPECTED_PARENT_TYPE: Record<LocationType, LocationType | null> = {
  [LocationType.SITE]: null,
  [LocationType.BUILDING]: LocationType.SITE,
  [LocationType.FLOOR]: LocationType.BUILDING,
  [LocationType.ROOM]: LocationType.FLOOR,
};

export interface LocationTreeNode extends LocationSnapshot {
  children: LocationTreeNode[];
}

export function assertValidParentType(
  type: LocationType,
  parentType: LocationType | null,
): void {
  const expected = EXPECTED_PARENT_TYPE[type];
  if (parentType !== expected) {
    throw new InvalidLocationParentError(type, parentType);
  }
}

export function assertCanDeleteLocation(deps: LocationDependencies): void {
  if (deps.children > 0 || deps.assets > 0 || deps.workOrders > 0) {
    throw new LocationNotEmptyError(deps);
  }
}

export function buildLocationTree(locations: Location[]): LocationTreeNode[] {
  const nodes = new Map<string, LocationTreeNode>();
  for (const loc of locations) {
    nodes.set(loc.id, { ...loc.toSnapshot(), children: [] });
  }

  const roots: LocationTreeNode[] = [];
  for (const node of nodes.values()) {
    if (node.parentId === null) {
      roots.push(node);
      continue;
    }
    const parent = nodes.get(node.parentId);
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortRecursive = (list: LocationTreeNode[]) => {
    list.sort((a, b) => a.name.localeCompare(b.name));
    for (const item of list) {
      sortRecursive(item.children);
    }
  };
  sortRecursive(roots);

  return roots;
}
