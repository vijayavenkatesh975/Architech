// Each transaction reads the revision and updates the same key atomically.
let opened;
function database() {
  return (opened ??= new Promise((resolve, reject) => {
    const r = indexedDB.open("architech-local", 1);
    r.onupgradeneeded = () =>
      r.result.createObjectStore("projects", { keyPath: "id" });
    r.onerror = () => reject(r.error);
    r.onsuccess = () => resolve(r.result);
  }));
}
export async function localProjects(path, project, method) {
  const db = await database();
  const [key, rev] = path.slice("projects/".length).split("?revision=");
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      "projects",
      project || method === "DELETE" ? "readwrite" : "readonly",
    );
    const store = tx.objectStore("projects");
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error || Error("Local save cancelled."));
    const request = key
      ? store.get(key)
      : project
        ? store.get("")
        : store.getAll();
    request.onsuccess = () => {
      const old = request.result;
      if (method === "DELETE") {
        store.delete(key);
        result = { deleted: true };
        return;
      }
      if (!project) {
        if (key && !old)
          return reject(Error("Project was removed in another tab."));
        result = key
          ? old
          : old
              .map(({ id, name, updated }) => ({ id, name, updated }))
              .sort((a, b) => b.updated - a.updated);
        return;
      }
      if (key && old?.revision !== Number(rev))
        return reject(Error("Project changed in another tab. Save a copy."));
      result = {
        id: key || crypto.randomUUID(),
        updated: Date.now(),
        revision: (old?.revision || 0) + 1,
        name: project.name,
      };
      store.put({ ...result, project });
    };
  });
}
