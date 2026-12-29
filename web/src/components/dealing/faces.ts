import { prettyCard } from "@/poker/core/cards";
import { cardMaterial } from "./card";
import { cardFace, jumboFace, plainFace } from "./textures";

type Face = ReturnType<typeof cardMaterial>;

/** The faces of the cards that will be seen, made ready before they are turned over. */
export class Faces {
  private readonly maps = new Map<string, Face>();
  private dead = false;

  /** `ready`: the face of a card came, maybe after the card itself. */
  constructor(
    private readonly ready: (code: string, face: Face) => void,
    private readonly jumbo = false,
  ) {}

  load(codes: readonly string[]) {
    for (const code of codes.filter((c) => !this.maps.has(c)))
      void (this.jumbo ? Promise.resolve().then(() => jumboFace(code)) : cardFace(code))
        .catch(() => plainFace(prettyCard(code)))
        .then((map) => {
          if (this.dead) return map.dispose();
          const face = cardMaterial(map);
          this.maps.set(code, face);
          this.ready(code, face);
        })
        // Not even its name could be drawn: the card stays as it is and the hand goes on.
        .catch(() => {});
  }

  of(code: string): Face | null {
    return this.maps.get(code) ?? null;
  }

  dispose() {
    this.dead = true;
    this.maps.forEach((face) => {
      face.map?.dispose();
      face.dispose();
    });
  }
}
