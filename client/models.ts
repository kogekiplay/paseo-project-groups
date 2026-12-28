import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { modelCatalogRpc, type ModelCatalogEntry } from "../shared/rpc";

export interface IndexedModel {
  id: string;
  label: string;
  thinking: ReadonlyMap<string, string>;
}

export interface ModelCatalog {
  byProviderId: ReadonlyMap<string, IndexedModel>;
  byProviderAlias: ReadonlyMap<string, IndexedModel>;
  byId: ReadonlyMap<string, IndexedModel>;
  byAlias: ReadonlyMap<string, IndexedModel>;
}

const EMPTY_THINKING: ReadonlyMap<string, string> = new Map();
const EMPTY_CATALOG: ModelCatalog = {
  byProviderId: new Map(),
  byProviderAlias: new Map(),
  byId: new Map(),
  byAlias: new Map(),
};

const catalogCache = new WeakMap<readonly ModelCatalogEntry[], ModelCatalog>();

function putModel(map: Map<string, IndexedModel>, key: string, model: IndexedModel) {
  const existing = map.get(key);
  if (!existing || (existing.label === existing.id && model.label !== model.id)) {
    map.set(key, model);
  }
}

function cachedCatalog(models: readonly ModelCatalogEntry[] | null | undefined): ModelCatalog {
  if (!models?.length) return EMPTY_CATALOG;
  let cached = catalogCache.get(models);
  if (!cached) {
    const byProviderId = new Map<string, IndexedModel>();
    const byProviderAlias = new Map<string, IndexedModel>();
    const byId = new Map<string, IndexedModel>();
    const byAlias = new Map<string, IndexedModel>();
    for (const entry of models) {
      const thinking = entry.thinkingOptions?.length
        ? new Map(entry.thinkingOptions.map((option) => [option.id, option.label]))
        : EMPTY_THINKING;
      const indexed: IndexedModel = { id: entry.id, label: entry.label, thinking };
      putModel(byProviderId, `${entry.provider}\0${entry.id}`, indexed);
      putModel(byId, entry.id, indexed);
      if (entry.aliases) {
        for (const alias of entry.aliases) {
          putModel(byProviderAlias, `${entry.provider}\0${alias}`, indexed);
          putModel(byAlias, alias, indexed);
        }
      }
    }
    cached = { byProviderId, byProviderAlias, byId, byAlias };
    catalogCache.set(models, cached);
  }
  return cached;
}

export function lookupModel(
  catalog: ModelCatalog | undefined,
  model: string,
  provider?: string | null,
): IndexedModel | undefined {
  if (!catalog) return undefined;
  const id = model.trim();
  if (!id) return undefined;
  const scope = provider?.trim();
  if (scope) {
    return catalog.byProviderId.get(`${scope}\0${id}`) ?? catalog.byProviderAlias.get(`${scope}\0${id}`);
  }
  return catalog.byId.get(id) ?? catalog.byAlias.get(id);
}

/**
 * A host's model and thinking labels from the provider snapshot. While enabled providers are
 * still loading it asks every 2 seconds, and every 10 once the session has read the list 8 times:
 * a provider can load again at any time, and its names must come back without a click.
 */
export function useModelCatalog(hostId: string | undefined): ModelCatalog {
  const read = useRpc(modelCatalogRpc);
  const query = useQuery({
    queryKey: ["project-groups", "models", hostId],
    queryFn: () => read({ hostId: hostId! }),
    enabled: Boolean(hostId),
    staleTime: 60_000,
    refetchInterval: (current) =>
      current.state.data?.loading ? (current.state.dataUpdateCount < 8 ? 2_000 : 10_000) : false,
    retry: 1,
  });
  return cachedCatalog(query.data?.models);
}
