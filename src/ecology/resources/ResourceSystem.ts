/**
 * Ecological Resources & Bio-cycling System.
 *
 * Models physical resource entities (food pellets, biofilm patches, shelter crevices)
 * and their coupling with environmental fields (nutrients, dissolved oxygen).
 */

import { Vector3D, IVector3D } from '../../space/physical/Vector3D';
import { ISpatialFieldProvider } from '../../space/fields/EnvironmentalField';
import { SeededRandom } from '../../core/random/SeededRandom';

export type ResourceType =
  | 'food_pellet'
  | 'biofilm_patch'
  | 'shelter_crevice'
  | 'vegetation_frond'
  | 'detritus';

export interface EcologicalResource {
  id: string;
  type: ResourceType;
  position: Vector3D;
  quantity: number; // 0 to 1 (or mass)
  maxQuantity: number;
  regenerationRate: number; // units per second (e.g. algae regrowth)
  createdAt: number;
  decayTimeSeconds: number;
  originAgentId?: string;
}

export interface IResourceSystemJSON {
  resources: {
    id: string;
    type: ResourceType;
    position: IVector3D;
    quantity: number;
    maxQuantity: number;
    regenerationRate: number;
    createdAt: number;
    decayTimeSeconds: number;
    originAgentId?: string;
  }[];
}

export class ResourceSystem {
  public resources: EcologicalResource[] = [];
  private resourceIdCounter: number = 0;

  constructor(private readonly random: SeededRandom = new SeededRandom()) {
    this.seedSheltersAndVegetation();
  }

  private nextResourceId(prefix: 'food' | 'detritus'): string {
    let id: string;
    do {
      id = `${prefix}_${++this.resourceIdCounter}`;
    } while (this.resources.some((resource) => resource.id === id));
    return id;
  }

  private seedSheltersAndVegetation() {
    // Reef shelter crevices
    this.resources.push({
      id: 'shelter_reef_left',
      type: 'shelter_crevice',
      position: new Vector3D(-6.0, -5.5, 0.0),
      quantity: 1.0,
      maxQuantity: 1.0,
      regenerationRate: 0,
      createdAt: 0,
      decayTimeSeconds: Infinity,
    });
    this.resources.push({
      id: 'shelter_reef_right',
      type: 'shelter_crevice',
      position: new Vector3D(6.0, -5.5, 0.0),
      quantity: 1.0,
      maxQuantity: 1.0,
      regenerationRate: 0,
      createdAt: 0,
      decayTimeSeconds: Infinity,
    });

    // Biofilm grazing patches on glass/rocks
    this.resources.push({
      id: 'biofilm_rock_center',
      type: 'biofilm_patch',
      position: new Vector3D(0.0, -6.2, 1.5),
      quantity: 0.8,
      maxQuantity: 1.0,
      regenerationRate: 0.005,
      createdAt: 0,
      decayTimeSeconds: Infinity,
    });
  }

  public addFoodPellet(pos: IVector3D, simTime: number, nutrition: number = 1.0): EcologicalResource {
    const pellet: EcologicalResource = {
      id: this.nextResourceId('food'),
      type: 'food_pellet',
      position: new Vector3D(pos.x, pos.y, pos.z),
      quantity: nutrition,
      maxQuantity: nutrition,
      regenerationRate: 0,
      createdAt: simTime,
      decayTimeSeconds: 45.0,
    };
    this.resources.push(pellet);
    return pellet;
  }

  public addDetritus(pos: IVector3D, simTime: number, biomass: number = 1.0, originAgentId?: string): EcologicalResource {
    const detritus: EcologicalResource = {
      id: this.nextResourceId('detritus'),
      type: 'detritus',
      position: new Vector3D(pos.x, pos.y, pos.z),
      quantity: biomass,
      maxQuantity: biomass,
      regenerationRate: 0,
      createdAt: simTime,
      decayTimeSeconds: 90.0,
      originAgentId,
    };
    this.resources.push(detritus);
    return detritus;
  }

  public lastUpdateSummary: {
    primaryProductionRU: number;
    dissolvedRU: number;
    decayedExpiredRU: number;
  } = { primaryProductionRU: 0, dissolvedRU: 0, decayedExpiredRU: 0 };

  public update(simDt: number, simTime: number, fields?: ISpatialFieldProvider): {
    primaryProductionRU: number;
    dissolvedRU: number;
    decayedExpiredRU: number;
  } {
    if (!Number.isFinite(simDt) || simDt <= 0) {
      this.lastUpdateSummary = { primaryProductionRU: 0, dissolvedRU: 0, decayedExpiredRU: 0 };
      return this.lastUpdateSummary;
    }
    const safeDt = Math.min(200.0, simDt);
    const safeTime = Number.isFinite(simTime) ? simTime : 0;

    let primaryProductionRU = 0;
    let dissolvedRU = 0;
    let decayedExpiredRU = 0;

    for (let i = this.resources.length - 1; i >= 0; i--) {
      const res = this.resources[i];

      // Sinking dynamics for food pellets & detritus (clamped at benthic substrate -6.5)
      if (res.type === 'food_pellet' || res.type === 'detritus') {
        if (res.position.y > -6.5) {
          res.position.y = Math.max(
            -6.5,
            res.position.y - (res.type === 'food_pellet' ? 0.65 : 0.4) * safeDt
          );
        }

        // Dissolve proportionally from solid resource pool into water-column dissolved food
        if (fields && res.quantity > 0 && this.random.next() < 0.2) {
          const bleed = Math.min(res.quantity, Math.min(0.5, 0.01 * safeDt));
          if (bleed > 0) {
            res.quantity = Math.max(0, res.quantity - bleed);
            dissolvedRU += bleed;
            fields.add(res.position.x, res.position.y, res.position.z, 'food', bleed);
          }
        }

        if (safeTime - res.createdAt > res.decayTimeSeconds) {
          // Remaining solid biomass mineralizes proportionally into nutrients & consumes oxygen
          const remaining = Math.max(0, res.quantity);
          decayedExpiredRU += remaining;
          if (fields) {
            const nutrientFactor = res.type === 'detritus' ? 0.35 : 0.15;
            fields.add(
              res.position.x,
              res.position.y,
              res.position.z,
              'nutrients',
              Math.max(0.05, remaining * nutrientFactor)
            );
            fields.add(
              res.position.x,
              res.position.y,
              res.position.z,
              'oxygen',
              -Math.max(0.01, remaining * 0.05)
            );
          }
          this.resources.splice(i, 1);
          continue;
        }
      }

      // Logistic photosynthesis/regrowth for biofilm patches & vegetation fronds
      if (res.regenerationRate > 0 && res.quantity < res.maxQuantity && res.maxQuantity > 0) {
        const headroom = Math.max(0.1, 1.0 - res.quantity / res.maxQuantity);
        let growthMultiplier = 1.0;

        if (fields) {
          const light = Math.max(0, Math.min(1, fields.sample(res.position.x, res.position.y, res.position.z, 'illumination')));
          const nut = Math.max(0, Math.min(1, fields.sample(res.position.x, res.position.y, res.position.z, 'nutrients')));
          // Michaelis-Menten / Monod saturation requires positive light and nutrients
          const lightLimitation = light > 0 ? light / (light + 0.25) : 0;
          const nutrientLimitation = nut > 0 ? nut / (nut + 0.15) : 0;
          growthMultiplier = 4.0 * lightLimitation * nutrientLimitation;

          // Photosynthetic oxygen generation proportional to irradiance
          if ((res.type === 'vegetation_frond' || res.type === 'biofilm_patch') && light > 0) {
            fields.add(res.position.x, res.position.y, res.position.z, 'oxygen', Math.min(1.0, 0.02 * light * safeDt));
          }
        }

        const beforeQty = res.quantity;
        const deltaQty = res.regenerationRate * growthMultiplier * headroom * safeDt;
        const afterQty = Math.min(res.maxQuantity, Math.max(0, beforeQty + deltaQty));
        const regrown = Math.max(0, afterQty - beforeQty);
        res.quantity = afterQty;
        primaryProductionRU += regrown;

        // Primary producers absorb trace local nutrients proportional to biomass synthesized
        if (fields && regrown > 0) {
          const localNut = Math.max(0, fields.sample(res.position.x, res.position.y, res.position.z, 'nutrients'));
          fields.add(res.position.x, res.position.y, res.position.z, 'nutrients', -Math.min(localNut, regrown * 0.15));
        }
      }
    }

    this.lastUpdateSummary = { primaryProductionRU, dissolvedRU, decayedExpiredRU };
    return this.lastUpdateSummary;
  }

  public consume(resourceId: string, amount: number, fields?: ISpatialFieldProvider): number {
    return this.consumeDetailed(resourceId, amount, fields).takenRU;
  }

  public consumeDetailed(
    resourceId: string,
    amount: number,
    fields?: ISpatialFieldProvider
  ): {
    resourceType: ResourceType | null;
    takenRU: number;
    residualRemovedRU: number;
  } {
    if (!Number.isFinite(amount) || amount <= 0) {
      return { resourceType: null, takenRU: 0, residualRemovedRU: 0 };
    }
    const idx = this.resources.findIndex((r) => r.id === resourceId);
    if (idx === -1) {
      return { resourceType: null, takenRU: 0, residualRemovedRU: 0 };
    }

    const res = this.resources[idx];
    const available = Math.max(0, res.quantity);
    const takenRU = Math.min(available, amount);
    res.quantity = Math.max(0, available - takenRU);

    // Metabolic excretion: feeding recycles local dissolved nutrients
    if (fields && takenRU > 0) {
      fields.add(res.position.x, res.position.y, res.position.z, 'nutrients', takenRU * 0.08);
    }

    let residualRemovedRU = 0;
    if ((res.type === 'food_pellet' || res.type === 'detritus') && res.quantity <= 0.01) {
      residualRemovedRU = res.quantity;
      if (fields && residualRemovedRU > 0) {
        fields.add(res.position.x, res.position.y, res.position.z, 'nutrients', residualRemovedRU * 0.15);
      }
      this.resources.splice(idx, 1);
    }

    return { resourceType: res.type, takenRU, residualRemovedRU };
  }

  public toJSON(): IResourceSystemJSON {
    return {
      resources: this.resources.map((r) => ({
        id: r.id,
        type: r.type,
        position: r.position.toJSON(),
        quantity: r.quantity,
        maxQuantity: r.maxQuantity,
        regenerationRate: r.regenerationRate,
        createdAt: r.createdAt,
        decayTimeSeconds: r.decayTimeSeconds,
        originAgentId: r.originAgentId,
      })),
    };
  }

  public fromJSON(data: IResourceSystemJSON): void {
    if (!data?.resources) return;
    this.resources = data.resources.map((r) => ({
      id: r.id,
      type: r.type,
      position: Vector3D.fromJSON(r.position),
      quantity: r.quantity,
      maxQuantity: r.maxQuantity,
      regenerationRate: r.regenerationRate,
      createdAt: r.createdAt,
      decayTimeSeconds: r.decayTimeSeconds,
      originAgentId: r.originAgentId,
    }));
  }
}
