export type Vector2 = [number, number];
export type Vector3 = [number, number, number];
export type EntityId = string;
export type LayerId = 'routes' | 'markers' | 'labels';
export interface CameraPose { position: Vector3; target: Vector3; zoom: number }
export type InteractionStep =
  | { action: 'camera'; preset: 'overview' | 'angle' | 'detail' }
  | ({ action: 'camera' } & CameraPose)
  | { action: 'orbit' | 'pan'; dx: number; dy: number }
  | { action: 'zoom'; delta: number }
  | { action: 'pick'; entityId: EntityId };
export type CanonicalScenarios = Array<
  | { id: string; kind: 'picking'; entityIds: EntityId[] }
  | { id: string; kind: 'held-out'; steps: InteractionStep[] }
  | { id: string; kind?: 'view'; camera: Omit<CameraPose, 'zoom'> & { zoom?: number }; time: number; selectedId?: EntityId | null; viewport?: Vector2; captureViewport?: Vector2 }
>;
export interface City {
  id: EntityId; kind: 'city'; name: string; position: Vector3;
  buildingBudget: number; landmarkId: EntityId;
}
export interface Landmark {
  id: EntityId; kind: 'landmark'; name: string; cityId: EntityId; position: Vector3;
  geometryType?: 'lighthouse' | 'bridge' | 'dome';
  geometry?: string;
}
export interface CanonicalScene {
  schemaVersion: 1; id?: string; title?: string; seed: number; upAxis: 'Y'; units?: string;
  platform: { bounds: { x: Vector2; z: Vector2 }; landHeight: number; waterHeight: number; shape?: string; terrain?: string };
  entities: Array<City | Landmark>;
  routes: Array<{ id: string; kind: 'road' | 'water'; points: Vector3[]; duration?: number }>;
  cameraConventions: { overviewPosition: Vector3; target: Vector3; projection?: string; worldUp?: Vector3 };
  cameraPresets?: Record<'overview' | 'angle' | 'detail', CameraPose>;
}
export interface LegacyScene {
  schemaVersion: 1; id: string; title: string; seed: number;
  cities: Array<{ id: EntityId; name: string; description: string; position: Vector2; size: Vector2; palette: 'harbor' | 'garden' | 'civic' | 'works' }>;
  landmarks: Array<{ id: EntityId; cityId: EntityId; name: string; description: string; position: Vector2; type: 'lighthouse' | 'hall' | 'glasshouse' | 'observatory' | 'tower' | 'market' }>;
  routes: Array<{ id: string; from: EntityId; to: EntityId; color: string; points: Vector2[]; duration: number }>;
  cameraPresets: Record<'overview' | 'angle' | 'detail', CameraPose>;
}
export interface EntitySelection {
  entityId: EntityId | null; entityType: 'city' | 'landmark' | null;
  sceneId: string; origin: 'api' | 'pointer-raycast' | 'control' | 'scene-load';
}
export interface FrameworkEventMap {
  'scene-ready': CustomEvent<{ sceneId: string; schemaVersion: 1; entityIds: EntityId[]; seed: number }>;
  'entity-select': CustomEvent<EntitySelection>;
  'camera-change': CustomEvent<{ camera: CameraPose }>;
  'camera-preset': CustomEvent<{ presetId: string; camera: CameraPose }>;
  'animation-state': CustomEvent<{ running: boolean; time: number }>;
  'layer-change': CustomEvent<{ layerId: LayerId; visible: boolean }>;
  'pick-result': CustomEvent<{ entityId: EntityId | null; ray: { origin: Vector3; direction: Vector3 }; triangle: number | null; pointer: Vector2 }>;
}
export interface ProjectedPoint { x: number; y: number; visible: boolean }
export type EventRecord = { [K in keyof FrameworkEventMap]: { type: K; detail: FrameworkEventMap[K]['detail']; time: number } }[keyof FrameworkEventMap];
export interface FrameworkState {
  schemaVersion: 1; sceneId: string; seed: number; selectedId: EntityId | null;
  camera: CameraPose; time: number; running: boolean; frameCount: number;
  lifecycle: { disposed: boolean; animationScheduled: boolean; animationCallbacks: number; contextLost: boolean; rendererBookkeeping: { geometries: number; textures: number } };
  layers: Record<LayerId, boolean>;
  sceneStats: Partial<Record<'buildings' | 'domes' | 'archedBridges' | 'beacons' | 'trees' | 'treeBuildingClearance' | 'windowInstances', number>>;
  render: { calls: number; triangles: number; labelLayoutPasses: number; boundsProjectionPasses: number; animationFrameCount: number; animationSamples: Array<{ atMs: number; completedAtMs: number; intervalMs: number; renderMs: number; drawCalls: number }> };
  entities: Array<{ id: EntityId; kind: 'city' | 'landmark'; name: string; position: Vector2; anchor: Vector3; cityId?: EntityId }>;
  events: EventRecord[];
}
export interface CityFramework {
  loadScene(scene: CanonicalScene | LegacyScene): { sceneId: string; entityCount: number };
  setCameraPreset(id: 'overview' | 'angle' | 'detail'): void;
  setCamera(camera: CameraPose): void;
  setTime(seconds: number): void;
  select(id: EntityId | null): void;
  setLayer(id: LayerId, visible: boolean): void;
  pause(): void; play(): void;
  dispose(): FrameworkState['lifecycle'];
  getState(): FrameworkState;
  projectEntity(id: EntityId): ProjectedPoint;
  projectSceneBounds(): Array<{ id: EntityId; left: number; right: number; top: number; bottom: number }>;
  markerPositions(): Array<ProjectedPoint & { id: string; world: Vector3 }>;
  clearEvents(): void;
}
declare global {
  interface Window { cityFramework: CityFramework }
  interface HTMLElementEventMap extends FrameworkEventMap {}
}
