export interface EntityTab {
  slug: string;
  label: string;
  type: string;
}

export interface EntityGroup {
  key: string;
  name: string;
  items: EntityTab[];
}

export const ENTITY_GROUPS: EntityGroup[] = [
  {
    key: 'analyses', name: 'Analyses', items: [
      { slug: 'reports', label: 'Reports', type: 'Report' },
      { slug: 'groupings', label: 'Groupings', type: 'Grouping' },
      { slug: 'malware-analyses', label: 'Malware analyses', type: 'Malware-Analysis' },
      { slug: 'security-coverages', label: 'Security coverages', type: 'Security-Coverage' },
      { slug: 'notes', label: 'Notes', type: 'Note' },
      { slug: 'external-references', label: 'External references', type: 'External-Reference' },
    ],
  },
  {
    key: 'cases', name: 'Cases', items: [
      { slug: 'incident-responses', label: 'Incident responses', type: 'Case-Incident' },
      { slug: 'requests-for-information', label: 'Requests for information', type: 'Case-Rfi' },
      { slug: 'requests-for-takedown', label: 'Requests for takedown', type: 'Case-Rft' },
      { slug: 'tasks', label: 'Tasks', type: 'Task' },
      { slug: 'feedbacks', label: 'Feedbacks', type: 'Feedback' },
    ],
  },
  {
    key: 'events', name: 'Events', items: [
      { slug: 'incidents', label: 'Incidents', type: 'Incident' },
      { slug: 'sightings', label: 'Sightings', type: 'Sighting' },
      { slug: 'observed-data', label: 'Observed data', type: 'Observed-Data' },
    ],
  },
  {
    key: 'observations', name: 'Observations', items: [
      { slug: 'observables', label: 'Observables', type: 'Stix-Cyber-Observable' },
      { slug: 'artifacts', label: 'Artifacts', type: 'Artifact' },
      { slug: 'indicators', label: 'Indicators', type: 'Indicator' },
      { slug: 'infrastructures', label: 'Infrastructures', type: 'Infrastructure' },
    ],
  },
  {
    key: 'threats', name: 'Threats', items: [
      { slug: 'threat-actors-group', label: 'Threat actors (group)', type: 'Threat-Actor-Group' },
      { slug: 'threat-actors-individual', label: 'Threat actors (individual)', type: 'Threat-Actor-Individual' },
      { slug: 'intrusion-sets', label: 'Intrusion sets', type: 'Intrusion-Set' },
      { slug: 'campaigns', label: 'Campaigns', type: 'Campaign' },
    ],
  },
  {
    key: 'arsenal', name: 'Arsenal', items: [
      { slug: 'malware', label: 'Malware', type: 'Malware' },
      { slug: 'channels', label: 'Channels', type: 'Channel' },
      { slug: 'tools', label: 'Tools', type: 'Tool' },
      { slug: 'vulnerabilities', label: 'Vulnerabilities', type: 'Vulnerability' },
    ],
  },
  {
    key: 'techniques', name: 'Techniques', items: [
      { slug: 'attack-patterns', label: 'Attack patterns', type: 'Attack-Pattern' },
      { slug: 'narratives', label: 'Narratives', type: 'Narrative' },
      { slug: 'courses-of-action', label: 'Courses of action', type: 'Course-Of-Action' },
      { slug: 'data-components', label: 'Data components', type: 'Data-Component' },
      { slug: 'data-sources', label: 'Data sources', type: 'Data-Source' },
    ],
  },
  {
    key: 'entities', name: 'Entities', items: [
      { slug: 'sectors', label: 'Sectors', type: 'Sector' },
      { slug: 'events', label: 'Events', type: 'Event' },
      { slug: 'organizations', label: 'Organizations', type: 'Organization' },
      { slug: 'security-platforms', label: 'Security platforms', type: 'SecurityPlatform' },
      { slug: 'systems', label: 'Systems', type: 'System' },
      { slug: 'individuals', label: 'Individuals', type: 'Individual' },
    ],
  },
  {
    key: 'locations', name: 'Locations', items: [
      { slug: 'regions', label: 'Regions', type: 'Region' },
      { slug: 'countries', label: 'Countries', type: 'Country' },
      { slug: 'administrative-areas', label: 'Administrative areas', type: 'Administrative-Area' },
      { slug: 'cities', label: 'Cities', type: 'City' },
      { slug: 'positions', label: 'Positions', type: 'Position' },
    ],
  },
];

export interface DataTab {
  slug: string;
  label: string;
  path: string;
}

export const DATA_TABS: DataTab[] = [
  { slug: 'entities', label: 'Entities', path: '/explorer/all-entities' },
  { slug: 'relationships', label: 'Relationships', path: '/data/relationships' },
  { slug: 'import', label: 'Import', path: '/data/import' },
  { slug: 'processing', label: 'Processing', path: '/data/processing' },
  { slug: 'sharing', label: 'Data sharing', path: '/data/sharing' },
  { slug: 'restriction', label: 'Restriction', path: '/data/restriction' },
  { slug: 'trash', label: 'Trash', path: '/data/trash' },
];

export interface SettingsTab {
  slug: string;
  label: string;
  path: string;
}

export const SETTINGS_TABS: SettingsTab[] = [
  { slug: 'parameters', label: 'Parameters', path: '/settings/parameters' },
  { slug: 'security', label: 'Security', path: '/settings/security' },
  { slug: 'customization', label: 'Customization', path: '/settings/customization' },
  { slug: 'taxonomies', label: 'Taxonomies', path: '/settings/taxonomies' },
  { slug: 'activity', label: 'Activity', path: '/settings/activity' },
  { slug: 'file-indexing', label: 'File indexing', path: '/settings/file-indexing' },
];

export const ALL_ENTITY_TABS: EntityTab[] = ENTITY_GROUPS.flatMap((g) => g.items);

// Kept as an alias so existing imports that show the explorer tab row continue
// to work while the full catalog is available through ENTITY_GROUPS.
export const EXPLORER_TABS = ALL_ENTITY_TABS;

export function findEntityTab(slug: string): EntityTab | undefined {
  return ALL_ENTITY_TABS.find((t) => t.slug === slug);
}

export function groupForTab(slug: string): EntityGroup | undefined {
  return ENTITY_GROUPS.find((g) => g.items.some((t) => t.slug === slug));
}

/** Map a display tab label from the integrations catalog to an explorer slug. */
export function entitySlugForLabel(label: string): string | null {
  const direct = ALL_ENTITY_TABS.find((t) => t.label.toLowerCase() === label.toLowerCase());
  if (direct) return direct.slug;
  const extras: Record<string, string> = {
    'threat actors': 'intrusion-sets',
    'targeted victims': 'reports',
    'targeted sectors': 'sectors',
    'world map · targeted countries': 'countries',
    'locations': 'countries',
    'sectors': 'sectors',
    'organizations': 'organizations',
  };
  return extras[label.toLowerCase()] || null;
}
