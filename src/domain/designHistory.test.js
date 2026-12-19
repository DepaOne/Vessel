import {
    beginDesignTransaction,
    canRedoDesign,
    canUndoDesign,
    commitDesignTransaction,
    createDesignHistory,
    pushDesignEdit,
    redoDesignHistory,
    undoDesignHistory
} from './designHistory';

const design = (height, diameter = 100) => ({ id: 'cup', dimensions: { height, diameter }, profile: { kind: 'default' } });

test('records, undoes and redoes an atomic design edit', () => {
    let history = createDesignHistory();
    history = pushDesignEdit(history, 'cup', design(100), design(120), 'Change height');

    expect(canUndoDesign(history, 'cup')).toBe(true);
    expect(canRedoDesign(history, 'cup')).toBe(false);

    const undone = undoDesignHistory(history, 'cup');
    expect(undone.design).toEqual(design(100));
    expect(undone.label).toBe('Change height');
    expect(canRedoDesign(undone.history, 'cup')).toBe(true);

    const redone = redoDesignHistory(undone.history, 'cup');
    expect(redone.design).toEqual(design(120));
});

test('commits one transaction and invalidates redo after a new edit', () => {
    let history = createDesignHistory();
    const transaction = beginDesignTransaction('cup', design(100), 'Drag height');
    history = commitDesignTransaction(history, transaction, design(115));
    history = undoDesignHistory(history, 'cup').history;
    history = pushDesignEdit(history, 'cup', design(100), design(130), 'Change height again');

    expect(canRedoDesign(history, 'cup')).toBe(false);
    expect(history.byDesign.cup.past).toHaveLength(1);
});

test('keeps independent histories and skips no-op edits', () => {
    let history = createDesignHistory();
    history = pushDesignEdit(history, 'cup-a', design(100), design(120), 'Edit A');
    history = pushDesignEdit(history, 'cup-b', { id: 'cup-b', dimensions: { height: 80 } }, { id: 'cup-b', dimensions: { height: 90 } }, 'Edit B');
    history = pushDesignEdit(history, 'cup-a', design(120), design(120), 'No-op');

    expect(canUndoDesign(history, 'cup-a')).toBe(true);
    expect(canUndoDesign(history, 'cup-b')).toBe(true);
    expect(history.byDesign['cup-a'].past).toHaveLength(1);
    expect(history.byDesign['cup-b'].past).toHaveLength(1);
});

test('bounds history capacity', () => {
    let history = createDesignHistory(2);
    history = pushDesignEdit(history, 'cup', design(100), design(120), '1');
    history = pushDesignEdit(history, 'cup', design(120), design(140), '2');
    history = pushDesignEdit(history, 'cup', design(140), design(160), '3');

    expect(history.byDesign.cup.past).toHaveLength(2);
});

test('snapshots remain isolated from later mutations', () => {
    const before = design(100);
    before.dimensions.extra = { value: 1 };
    let history = pushDesignEdit(createDesignHistory(), 'cup', before, design(120), 'Edit');

    before.dimensions.extra.value = 99;
    expect(history.byDesign.cup.past[0].before.dimensions.extra.value).toBe(1);
});
