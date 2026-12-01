export class History {
  constructor(initialState) {
    this.states = [initialState];
    this.labels = ['Старт'];
    this.index = 0;
    this.limit = 90;
  }

  reset(state, label = 'Старт') {
    this.states = [state];
    this.labels = [label];
    this.index = 0;
  }

  current() {
    return this.states[this.index];
  }

  push(state, label = 'Изменение') {
    if (state === this.current()) return false;
    this.states = this.states.slice(0, this.index + 1);
    this.labels = this.labels.slice(0, this.index + 1);
    this.states.push(state);
    this.labels.push(label);
    this.index += 1;
    if (this.states.length > this.limit) {
      const drop = this.states.length - this.limit;
      this.states.splice(0, drop);
      this.labels.splice(0, drop);
      this.index -= drop;
    }
    return true;
  }

  canUndo() {
    return this.index > 0;
  }

  canRedo() {
    return this.index < this.states.length - 1;
  }

  undo() {
    if (!this.canUndo()) return null;
    this.index -= 1;
    return this.states[this.index];
  }

  redo() {
    if (!this.canRedo()) return null;
    this.index += 1;
    return this.states[this.index];
  }
}
