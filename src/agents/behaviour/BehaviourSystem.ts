/**
 * Autonomous Behaviour Selection Layer.
 *
 * Implements:
 *  - wander
 *  - school
 *  - follow
 *  - avoid
 *  - flee
 *  - feed
 *  - rest
 *  - investigate
 *  - approach
 *  - socialise
 *  - defend
 *  - explore
 *
 * Generates behaviour candidates based on:
 *  Drives + Perception + Memory + Relationships + Environment + Risk -> Scored Candidates -> Selected Behaviour.
 */

import { Vector3D } from '../../space/physical/Vector3D';
import { DriveSystem } from '../drives/DriveSystem';
import { MemorySystem } from '../memory/MemorySystem';
import { RelationshipSystem } from '../relationships/RelationshipSystem';
import {
  PerceivedAgent,
  PerceivedHazard,
  PerceivedResource,
  PerceivedAcousticEvent,
  PerceivedAcousticSensoryState,
} from '../perception/PerceptionSystem';

export type BehaviourType =
  | 'wander'
  | 'school'
  | 'follow'
  | 'avoid'
  | 'flee'
  | 'feed'
  | 'rest'
  | 'investigate'
  | 'approach'
  | 'socialise'
  | 'defend'
  | 'explore'
  | 'migrate'
  | 'mate';

export interface BehaviourCandidate {
  type: BehaviourType;
  score: number;
  urgency: number;
  targetPosition?: Vector3D;
  targetEntityId?: string;
  reason: string;
}

export interface ActiveBehaviour {
  type: BehaviourType;
  targetPosition?: Vector3D;
  targetEntityId?: string;
  desiredSpeedMultiplier: number;
  startTime: number;
  reason: string;
}

export interface DecisionTraceCandidate {
  type: BehaviourType;
  score: number;
  urgency: number;
  targetEntityId?: string;
  reason: string;
}

export interface DecisionTraceSnapshot {
  simTime: number;
  selectedBehaviour: BehaviourType;
  selectedScore: number;
  topCandidateBehaviour: BehaviourType;
  topCandidateScore: number;
  runnerUpBehaviour?: BehaviourType;
  runnerUpScore?: number;
  hysteresisHeld: boolean;
  hysteresisThreshold: number;
  hysteresisWindowRemaining: number;
  candidates: DecisionTraceCandidate[];
}

export class BehaviourSystem {
  public currentBehaviour: ActiveBehaviour = {
    type: 'wander',
    desiredSpeedMultiplier: 1.0,
    startTime: 0,
    reason: 'Initial default wander',
  };
  public lastDecisionTrace?: DecisionTraceSnapshot;

  /**
   * Generates scored candidate behaviours based on internal motivations and external perceptions
   */
  public generateCandidates(
    agentId: string,
    selfPos: Vector3D,
    drives: DriveSystem,
    memory: MemorySystem,
    relationships: RelationshipSystem,
    perceivedAgents: PerceivedAgent[],
    perceivedResources: PerceivedResource[],
    perceivedHazards: PerceivedHazard[],
    simTime: number,
    migrationTarget?: { habitatId: string; position: Vector3D; suitabilityDelta: number },
    canReproduce: boolean = false,
    perceivedAcoustics: PerceivedAcousticEvent[] = [],
    acousticSensoryState?: PerceivedAcousticSensoryState,
    preferredFoodTypes?: readonly string[]
  ): BehaviourCandidate[] {
    const candidates: BehaviourCandidate[] = [];

    const hunger = drives.get('hunger');
    const fear = drives.get('fear');
    const curiosity = drives.get('curiosity');
    const rest = drives.get('rest');
    const exploration = drives.get('exploration');
    const socialisation = drives.get('socialisation');
    const territoriality = drives.get('territoriality');

    // 0. ACOUSTIC STARTLE REFLEX (immediate acoustic survival override)
    // Fish detect pressure shockwaves and sudden vibrations via lateral line & otoliths
    const startlingSounds = perceivedAcoustics.filter((a) => a.isStartling);
    if (startlingSounds.length > 0) {
      const topStartle = startlingSounds[0];
      let away = selfPos.clone().sub(topStartle.position).normalize();
      if (away.lengthSq() < 0.001) {
        away = new Vector3D(0.5, 0.5, 0.5).normalize();
      }
      const escapeTarget = selfPos.clone().addScaled(away, 8.5);
      const startleScore = 2.4 + topStartle.perceivedIntensity * 3.0; // Overrides routine cruising
      candidates.push({
        type: 'flee',
        score: startleScore,
        urgency: Math.min(1.0, 0.65 + topStartle.perceivedIntensity * 0.35),
        targetPosition: escapeTarget,
        reason: `Acoustic startle reflex: evading sudden ${topStartle.sourceType.replace(/_/g, ' ')} shock at (${topStartle.position.x.toFixed(1)}, ${topStartle.position.y.toFixed(1)}) (loudness ${(topStartle.perceivedIntensity * 100).toFixed(0)}%)`,
      });
    }

    // 1. FLEE (survival imperative from visual hazards / fear drive)
    if (perceivedHazards.length > 0 || fear > 0.45) {
      let threatLevel = fear;
      let escapeDir = new Vector3D(0, 0, 0);

      for (const h of perceivedHazards) {
        threatLevel = Math.max(threatLevel, h.threatLevel);
        const away = selfPos.clone().sub(h.position).normalize();
        escapeDir.add(away);
      }

      if (threatLevel > 0.3) {
        escapeDir.normalize();
        candidates.push({
          type: 'flee',
          score: threatLevel * 2.5, // High priority override
          urgency: threatLevel,
          targetPosition: selfPos.clone().sub(escapeDir),
          reason: `Evading hazard/threat (threat level: ${threatLevel.toFixed(2)})`,
        });
      }
    }

    // 1.5 REMEMBERED THREAT (short-lived spatial avoidance after a hazard leaves view)
    if (perceivedHazards.length === 0 && fear > 0.15) {
      const rememberedThreat = memory.getMostSalientMemory('hazard_avoided');
      if (rememberedThreat && rememberedThreat.strength > 0.3) {
        const threatPosition = new Vector3D(
          rememberedThreat.location.x,
          rememberedThreat.location.y,
          rememberedThreat.location.z
        );
        candidates.push({
          type: 'flee',
          score: fear * 1.35 + rememberedThreat.strength * 1.05,
          urgency: Math.min(1.0, fear * 0.7 + rememberedThreat.strength * 0.3),
          targetPosition: threatPosition,
          reason: `Avoiding remembered hazard location (memory strength: ${rememberedThreat.strength.toFixed(2)})`,
        });
      }
    }

    // 1.7 REMEMBERED SHELTER (retreat to a previously discovered refuge under stress)
    if (fear > 0.3) {
      const shelterMemory = memory.getMostSalientMemory('shelter_found');
      if (shelterMemory && shelterMemory.valence > 0.1 && shelterMemory.strength > 0.2) {
        candidates.push({
          type: 'migrate',
          score: 1.35 + fear * 1.1 + shelterMemory.strength * 0.45,
          urgency: Math.min(1.0, fear),
          targetPosition: new Vector3D(
            shelterMemory.location.x,
            shelterMemory.location.y,
            shelterMemory.location.z
          ),
          reason: `Retreating to remembered shelter (memory strength: ${shelterMemory.strength.toFixed(2)})`,
        });
      }
    }

    // 2. FEED (energy replenishment)
    const foodResources = perceivedResources.filter((r) => {
      if (r.quantity !== undefined && r.quantity <= 0) return false;
      if (preferredFoodTypes && preferredFoodTypes.length > 0) {
        if (preferredFoodTypes.includes(r.type)) return true;
        // Preserve compatibility for synthetic unit fixtures using generic 'food' or 'biofilm' tags
        if (r.type === 'food') return true;
        if (r.type === 'biofilm' && preferredFoodTypes.includes('biofilm_patch')) return true;
        return false;
      }
      return (
        r.type === 'food' ||
        r.type === 'biofilm' ||
        r.type === 'biofilm_patch' ||
        r.type === 'detritus' ||
        r.type === 'food_pellet' ||
        r.type === 'vegetation_frond'
      );
    });
    if (foodResources.length > 0 && hunger > 0.25) {
      // Find closest salient food item
      foodResources.sort((a, b) => (a.distance / a.salience) - (b.distance / b.salience));
      const targetFood = foodResources[0];
      candidates.push({
        type: 'feed',
        score: hunger * 1.8 + targetFood.salience * 0.6,
        urgency: hunger,
        targetPosition: targetFood.position,
        targetEntityId: targetFood.id,
        reason: `Targeting detected food (hunger: ${hunger.toFixed(2)})`,
      });
    } else if (hunger > 0.4) {
      // Memory-biased foraging: recall positive food site
      const foodMem = memory.getMostSalientMemory('food_discovered');
      if (foodMem && foodMem.strength > 0.2) {
        candidates.push({
          type: 'feed',
          score: hunger * 1.4 * foodMem.strength,
          urgency: hunger * 0.8,
          targetPosition: new Vector3D(foodMem.location.x, foodMem.location.y, foodMem.location.z),
          reason: `Navigating to remembered food discovery site (salience: ${foodMem.strength.toFixed(2)})`,
        });
      }
    }

    // 2.3 ACOUSTIC FORAGING ATTRACTION (hearing food-drop impacts or nearby feeding clicks)
    const attractiveSounds = perceivedAcoustics.filter((a) => a.isAttractive);
    if (attractiveSounds.length > 0 && (hunger > 0.15 || curiosity > 0.35)) {
      const topFoodSound = attractiveSounds[0];
      candidates.push({
        type: hunger > 0.3 ? 'feed' : 'investigate',
        score: hunger * 1.9 + topFoodSound.perceivedIntensity * 1.4,
        urgency: Math.min(1.0, hunger + 0.35),
        targetPosition: topFoodSound.position,
        reason: `Investigating acoustic feeding / surface impact sound at (${topFoodSound.position.x.toFixed(1)}, ${topFoodSound.position.y.toFixed(1)}) (perceived loudness: ${(topFoodSound.perceivedIntensity * 100).toFixed(0)}%)`,
      });
    }

    // 2.5 MATE / COURTSHIP (reproductive imperative)
    if (canReproduce) {
      const matureConspecifics = perceivedAgents.filter((a) => a.isConspecific);
      for (const partner of matureConspecifics) {
        const rel = relationships.getRelationship(partner.id);
        if (rel.affinity > 0.05 && rel.fear < 0.25) {
          candidates.push({
            type: 'mate',
            score: 1.6 + rel.affinity * 0.5,
            urgency: 0.75,
            targetPosition: partner.position,
            targetEntityId: partner.id,
            reason: `Initiating courtship approach with partner ${partner.id}`,
          });
          break;
        }
      }
    }

    // 2.8 MIGRATE (Habitat suitability differential)
    if (migrationTarget && migrationTarget.suitabilityDelta > 0.25) {
      candidates.push({
        type: 'migrate',
        score: exploration * 0.8 + migrationTarget.suitabilityDelta * 1.2,
        urgency: migrationTarget.suitabilityDelta * 0.7,
        targetPosition: migrationTarget.position,
        reason: `Migrating to higher-suitability habitat (${migrationTarget.habitatId})`,
      });
    }

    // 3. INVESTIGATE (curiosity)
    if (curiosity > 0.35) {
      // Check for unfamiliar agents or curious landmarks
      const unfamiliarAgents = perceivedAgents.filter((a) => {
        const rel = relationships.getRelationship(a.id);
        return rel.familiarity < 0.35 && rel.fear < 0.2;
      });

      if (unfamiliarAgents.length > 0) {
        const target = unfamiliarAgents[0];
        candidates.push({
          type: 'investigate',
          score: curiosity * 1.3 + (1.0 - target.distance / 8.0) * 0.4,
          urgency: curiosity * 0.7,
          targetPosition: target.position,
          targetEntityId: target.id,
          reason: `Investigating unfamiliar peer ${target.species}`,
        });
      } else {
        // Check recent memory for novel locations
        const salientMem = memory.getMostSalientMemory();
        if (salientMem && salientMem.valence > 0) {
          candidates.push({
            type: 'investigate',
            score: curiosity * 0.9,
            urgency: curiosity * 0.5,
            targetPosition: new Vector3D(salientMem.location.x, salientMem.location.y, salientMem.location.z),
            reason: `Re-visiting positive memory site (${salientMem.eventType})`,
          });
        }
      }
    }

    // 4. SCHOOL / SOCIALISE
    const conspecifics = perceivedAgents.filter((a) => a.isConspecific);
    if (conspecifics.length >= 2 && socialisation > 0.3) {
      candidates.push({
        type: 'school',
        score: socialisation * 1.2 + Math.min(1.0, conspecifics.length * 0.15),
        urgency: socialisation * 0.6,
        reason: `Cohesive schooling with ${conspecifics.length} conspecifics`,
      });
    } else if (conspecifics.length === 1 && socialisation > 0.4) {
      const peer = conspecifics[0];
      const rel = relationships.getRelationship(peer.id);
      if (rel.affinity >= -0.2) {
        candidates.push({
          type: 'socialise',
          score: socialisation * 1.1 + rel.affinity * 0.4,
          urgency: socialisation * 0.5,
          targetPosition: peer.position,
          targetEntityId: peer.id,
          reason: `Approaching bonded peer for interaction`,
        });
      }
    }

    // 5. REST (energy conservation / fatigue)
    if (rest > 0.5) {
      candidates.push({
        type: 'rest',
        score: rest * 1.4,
        urgency: rest,
        reason: `Fatigue threshold reached (rest drive: ${rest.toFixed(2)})`,
      });
    }

    // 6. DEFEND / TERRITORIALITY
    if (territoriality > 0.5) {
      const intruders = perceivedAgents.filter((a) => {
        const rel = relationships.getRelationship(a.id);
        return rel.dominance < 0.2 && rel.familiarity < 0.4 && a.distance < 3.0;
      });
      if (intruders.length > 0) {
        const intruder = intruders[0];
        candidates.push({
          type: 'defend',
          score: territoriality * 1.5,
          urgency: territoriality * 0.8,
          targetPosition: intruder.position,
          targetEntityId: intruder.id,
          reason: `Displaying defensive posturing against intruder`,
        });
      }
    }

    // 7. EXPLORE (environmental roaming)
    if (exploration > 0.3) {
      candidates.push({
        type: 'explore',
        score: exploration * 1.0,
        urgency: exploration * 0.4,
        reason: `Patrolling territory and checking habitat fringes`,
      });
    }

    // 8. BASELINE WANDER (always available default)
    candidates.push({
      type: 'wander',
      score: 0.35,
      urgency: 0.1,
      reason: 'Ambient baseline cruising',
    });

    return candidates.sort((a, b) => b.score - a.score);
  }

  /**
   * Selects highest scoring candidate with hysteresis (avoids thrashing every tick)
   */
  public selectBehaviour(
    candidates: BehaviourCandidate[],
    simTime: number,
    hysteresisThreshold: number = 0.25
  ): ActiveBehaviour {
    if (candidates.length === 0) {
      return this.currentBehaviour;
    }

    const best = candidates[0];
    const runnerUp = candidates[1];

    // If current behaviour is still active and best isn't significantly better, persist
    const currentStillValid = candidates.find((c) => c.type === this.currentBehaviour.type);
    const elapsedInCurrent = simTime - this.currentBehaviour.startTime;
    const hysteresisHeld = Boolean(
      currentStillValid &&
      currentStillValid.type !== 'flee' &&
      best.type !== 'flee' &&
      best.score < currentStillValid.score + hysteresisThreshold &&
      elapsedInCurrent < 2.5
    );

    const topCandidates: DecisionTraceCandidate[] = candidates.slice(0, 5).map((c) => ({
      type: c.type,
      score: c.score,
      urgency: c.urgency,
      targetEntityId: c.targetEntityId,
      reason: c.reason,
    }));

    if (hysteresisHeld && currentStillValid) {
      this.lastDecisionTrace = {
        simTime,
        selectedBehaviour: this.currentBehaviour.type,
        selectedScore: currentStillValid.score,
        topCandidateBehaviour: best.type,
        topCandidateScore: best.score,
        runnerUpBehaviour: best.type !== this.currentBehaviour.type ? best.type : runnerUp?.type,
        runnerUpScore: best.type !== this.currentBehaviour.type ? best.score : runnerUp?.score,
        hysteresisHeld: true,
        hysteresisThreshold,
        hysteresisWindowRemaining: Math.max(0, 2.5 - elapsedInCurrent),
        candidates: topCandidates,
      };
      return this.currentBehaviour;
    }

    let speedMult = 1.0;
    switch (best.type) {
      case 'flee': speedMult = 1.9; break;
      case 'feed': speedMult = 1.3; break;
      case 'school': speedMult = 1.0; break;
      case 'investigate': speedMult = 0.65; break;
      case 'rest': speedMult = 0.2; break;
      case 'defend': speedMult = 0.8; break;
      case 'explore': speedMult = 1.1; break;
      case 'migrate': speedMult = 1.25; break;
      case 'mate': speedMult = 0.75; break;
      case 'wander': default: speedMult = 0.9; break;
    }

    this.currentBehaviour = {
      type: best.type,
      targetPosition: best.targetPosition,
      targetEntityId: best.targetEntityId,
      desiredSpeedMultiplier: speedMult,
      startTime: simTime,
      reason: best.reason,
    };

    this.lastDecisionTrace = {
      simTime,
      selectedBehaviour: this.currentBehaviour.type,
      selectedScore: best.score,
      topCandidateBehaviour: best.type,
      topCandidateScore: best.score,
      runnerUpBehaviour: runnerUp?.type,
      runnerUpScore: runnerUp?.score,
      hysteresisHeld: false,
      hysteresisThreshold,
      hysteresisWindowRemaining: 2.5,
      candidates: topCandidates,
    };

    return this.currentBehaviour;
  }
}
