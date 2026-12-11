/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export {
  AquariumOntology,
  AquariumOntologyService,
  type TaxonRank,
  type TrophicGuild,
  type LocomotionRegime,
  type HabitatZone,
  type OntologyRelationType,
  type OntologyNode,
  type OntologyRelation,
  type OntologyValidationReport,
  type TaxonomicLineageSummary,
} from './AquariumOntology';

export {
  COMPLETE_CAUSAL_LOOPS,
  auditOntologyRelations,
  getRelationAuditEntry,
  relationKey,
  type CausalCouplingAuditReport,
  type CausalCouplingStatus,
  type CausalCouplingSummary,
  type CausalProvenance,
  type CausalRelationAuditEntry,
  type CompleteCausalLoopSpec,
} from './CausalCouplingAudit';
