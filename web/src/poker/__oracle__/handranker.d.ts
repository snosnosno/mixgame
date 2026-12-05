// Minimal types for the test-only oracle `handranker` (BSD-2-Clause, devDependency).
declare module "handranker" {
  interface RankedHand {
    id: number;
    ranking: string;
    description: string;
  }
  type Groups = RankedHand[][];
  const Ranker: {
    orderHands(hands: { id: number; cards: string[] }[], board: string[], gameType: string): Groups | { high: Groups; low: Groups | false };
    TEXAS_HOLDEM: string;
    OMAHA_HI: string;
    OMAHA_HI_LO: string;
    STUD: string;
    STUD_HI_LO: string;
    RAZZ: string;
    DEUCE_TO_SEVEN: string;
  };
  export default Ranker;
}
