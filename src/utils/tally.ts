import { GameState, Player } from "../types";

export interface Tally {
  player: Player;
  took: number;
  gave: number;
}

/** Everyone's total for the whole night, thirstiest first. */
export function tallyNight(state: GameState): Tally[] {
  return state.players
    .map((player) => {
      let took = 0;
      let gave = 0;
      for (const r of state.allResults) {
        if (r.player.id !== player.id) continue;
        if (r.correct) gave += r.drinks;
        else took += r.drinks;
      }
      for (const row of state.pyramidResults) {
        for (const m of row.matches) {
          if (m.player.id !== player.id) continue;
          if (m.action === "give") gave += m.drinks;
          else took += m.drinks;
        }
      }
      // Handed-out drinks: the giver was counted above, this is the receiving end.
      for (const a of state.pendingDrinkAssignments) {
        if (a.toPlayerId === player.id) took += a.amount;
      }
      return { player, took, gave };
    })
    .sort((a, b) => b.took - a.took);
}

/** One line per matching player for a pyramid row, adding up their matches. */
export function rowCallouts(state: GameState, row: number): { player: Player; amount: number }[] {
  const totals = new Map<string, { player: Player; amount: number }>();
  for (const result of state.pyramidResults) {
    if (result.row !== row) continue;
    for (const m of result.matches) {
      const entry = totals.get(m.player.id) ?? { player: m.player, amount: 0 };
      entry.amount += m.drinks;
      totals.set(m.player.id, entry);
    }
  }
  return [...totals.values()].filter((t) => t.amount > 0);
}
