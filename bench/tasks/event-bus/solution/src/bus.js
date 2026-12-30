export class Bus {
  #listeners = new Map();

  #add(event, entry) {
    if (!this.#listeners.has(event)) this.#listeners.set(event, []);
    this.#listeners.get(event).push(entry);
    return () => this.#remove(event, e => e === entry);
  }

  #remove(event, test) {
    const list = this.#listeners.get(event) || [], i = list.findIndex(test);
    if (i >= 0) list.splice(i, 1);
  }

  on(event, fn) { return this.#add(event, { fn }); }
  once(event, fn) { return this.#add(event, { fn, once: true }); }
  off(event, fn) { this.#remove(event, e => e.fn === fn); }

  emit(event, ...args) {
    const list = [...(this.#listeners.get(event) || [])];
    for (const e of list) {
      if (e.once) this.#remove(event, x => x === e);
      e.fn(...args);
    }
    return list.length > 0;
  }
}
