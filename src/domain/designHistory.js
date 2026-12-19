const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));

export function createDesignHistory(capacity = 100) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new Error('History capacity must be a positive integer');
    return { capacity, byDesign: {} };
}

export function beginDesignTransaction(designId, before, label) {
    if (!designId || !before || !label) throw new Error('Design transaction requires design, before state and label');
    return { designId, before: clone(before), label };
}

export function commitDesignTransaction(history, transaction, after) {
    if (!transaction || !after) return history;
    if (JSON.stringify(transaction.before) === JSON.stringify(after)) return history;

    const existing = history.byDesign[transaction.designId] || { past: [], future: [] };
    const entry = {
        label: transaction.label,
        before: clone(transaction.before),
        after: clone(after)
    };
    const past = [...existing.past, entry].slice(-history.capacity);

    return {
        ...history,
        byDesign: {
            ...history.byDesign,
            [transaction.designId]: { past, future: [] }
        }
    };
}

export function pushDesignEdit(history, designId, before, after, label) {
    return commitDesignTransaction(history, beginDesignTransaction(designId, before, label), after);
}

export function undoDesignHistory(history, designId) {
    const existing = history.byDesign[designId];
    if (!existing?.past.length) return { history, changed: false, design: null, label: null };

    const entry = existing.past[existing.past.length - 1];
    const past = existing.past.slice(0, -1);
    const future = [entry, ...existing.future];

    return {
        history: {
            ...history,
            byDesign: {
                ...history.byDesign,
                [designId]: { past, future }
            }
        },
        changed: true,
        design: clone(entry.before),
        label: entry.label
    };
}

export function redoDesignHistory(history, designId) {
    const existing = history.byDesign[designId];
    if (!existing?.future.length) return { history, changed: false, design: null, label: null };

    const entry = existing.future[0];
    const future = existing.future.slice(1);
    const past = [...existing.past, entry].slice(-history.capacity);

    return {
        history: {
            ...history,
            byDesign: {
                ...history.byDesign,
                [designId]: { past, future }
            }
        },
        changed: true,
        design: clone(entry.after),
        label: entry.label
    };
}

export function canUndoDesign(history, designId) {
    return Boolean(history.byDesign[designId]?.past.length);
}

export function canRedoDesign(history, designId) {
    return Boolean(history.byDesign[designId]?.future.length);
}
