import type { Texture } from "three";
import { prettyCard } from "@/poker/core/cards";
import { cardMaterial } from "./card";
import { cardFace, jumboFace, plainFace } from "./textures";

type Face = ReturnType<typeof cardMaterial>;

/** The faces of the cards that will be seen, made ready before they are turned over. */
export class Faces {
  private readonly maps = new Map<string, Texture>();
  private dead = false;

  /** `ready`: the face of a card came, maybe after the card itself. */
  constructor(
    private readonly ready: (code: string, face: Face) => void,
    private readonly jumbo = false,
  ) {}

  load(codes: readonly string[]) {
    for (const code of codes.filter((c) => !this.maps.has(c)))
      void (this.jumbo ? Promise.resolve(jumboFace(code)) : cardFace(code))
        .catch(() => plainFace(prettyCard(code)))
        .then((map) => {
          if (this.dead) return map.dispose();
          this.maps.set(code, map);
          this.ready(code, cardMaterial(map));
        });
  }

  of(code: string): Face | null {
    const map = this.maps.get(code);
    return map ? cardMaterial(map) : null;
  }

  dispose() {
    this.dead = true;
    this.maps.forEach((t) => t.dispose());
  }
}
