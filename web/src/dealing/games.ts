/** The games that can be dealt on the 3D table. */
export const DEALT = ["nlhe", "plo", "plo5", "plo6", "plo8", "bigo", "shortdeck", "nlhedb", "plodb", "plo8db", "stud", "stud8", "razz", "27td", "27sd", "badugi", "badeucey", "badacey"] as const;
export type Dealt = (typeof DEALT)[number];

export const isDealt = (id: string | null): id is Dealt => DEALT.some((d) => d === id);
