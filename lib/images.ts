import type { StaticImageData } from "next/image";
import paletteKnifeCloseup from "@/public/images/studio/palette-knife-closeup.jpg";
import groupLongTable from "@/public/images/studio/group-long-table.jpg";
import groupGalleryWalls from "@/public/images/studio/group-gallery-walls.jpg";
import paintingWithCoffee from "@/public/images/studio/painting-with-coffee.jpg";
import portraitPainter from "@/public/images/studio/portrait-painter.jpg";
import paletteKnifePainter from "@/public/images/studio/palette-knife-painter.jpg";
import friendsLaughingStudio from "@/public/images/studio/friends-laughing-studio.jpg";
import figurineHandsCloseup from "@/public/images/studio/figurine-hands-closeup.jpg";
import duoFigurinesLounge from "@/public/images/studio/duo-figurines-lounge.jpg";
import crewFigurinesCheering from "@/public/images/studio/crew-figurines-cheering.jpg";
import finishedFigurines from "@/public/images/studio/finished-figurines.jpg";
import platterAndPaints from "@/public/images/studio/platter-and-paints.jpg";
import splatterAction from "@/public/images/studio/splatter-action.jpg";
import splatterRoom from "@/public/images/studio/splatter-room.jpg";
import teamBonding from "@/public/images/studio/team-bonding.jpg";
import birthdayCelebration from "@/public/images/studio/birthday-celebration.jpg";
import dateNight from "@/public/images/studio/date-night.jpg";

/**
 * Bundled brand imagery (AI-generated, supplied by the client) used until
 * real photography is uploaded in admin. Anything uploaded for a location,
 * experience, event or the gallery always wins over these.
 */
export type MoodImage = { src: StaticImageData; alt: string; position?: string };
/** What a photo slot renders: an uploaded URL or a bundled image. */
export type PhotoSource = { src: string | StaticImageData; alt: string; position?: string };

const IMG = {
  crewCheering: {
    src: crewFigurinesCheering,
    alt: "A group of friends cheering as one holds up a freshly painted figurine, with food platters on the table",
    position: "50% 40%",
  },
  duoLounge: {
    src: duoFigurinesLounge,
    alt: "Two friends laughing as they paint small figurines over wine and a food platter",
  },
  figurineHands: {
    src: figurineHandsCloseup,
    alt: "Close-up of hands painting a small ceramic figurine, with paint pots and a glass of wine",
    position: "45% 50%",
  },
  finished: {
    src: finishedFigurines,
    alt: "A row of brightly hand-painted animal figurines drying on a wooden table",
  },
  platter: {
    src: platterAndPaints,
    alt: "Overhead view of a food platter, drinks, paint pots, brushes and half-painted figurines",
  },
  splatterAction: {
    src: splatterAction,
    alt: "Friends in white coveralls and goggles throwing bright paint at large canvases",
    position: "60% 50%",
  },
  splatterRoom: {
    src: splatterRoom,
    alt: "A white room covered in colourful paint splatters, with a blank canvas on an easel",
  },
  teamBonding: {
    src: teamBonding,
    alt: "Colleagues painting figurines around a long table as one reads out a character card",
  },
  birthday: {
    src: birthdayCelebration,
    alt: "A birthday celebration with balloons, cake and friends painting figurines",
  },
  dateNight: {
    src: dateNight,
    alt: "Two friends painting small figurines together at a candlelit table",
  },
  friendsLaughing: {
    src: friendsLaughingStudio,
    alt: "Friends laughing together while painting at a studio table",
  },
} satisfies Record<string, MoodImage>;

/** Typed as MoodImage so every entry has the same optional fields. */
const moods = <K extends string>(m: Record<K, MoodImage>) => m;

export const MOOD = moods({
  hero: IMG.crewCheering,
  about: {
    src: groupLongTable,
    alt: "A group painting together around a long studio table",
  },
  teamEvent: {
    src: groupGalleryWalls,
    alt: "A big group painting at a long table and easels in a bright studio",
  },
  privateHero: IMG.birthday,
  whosWho: IMG.teamBonding,
  passTheFigurine: IMG.figurineHands,
  splatter: IMG.splatterAction,
  comeAsYouAre: {
    src: portraitPainter,
    alt: "A man painting a portrait, relaxed, with coffee and fruit beside him",
    position: "35% 50%",
  },
  makeItSocial: {
    src: paletteKnifePainter,
    alt: "A woman painting with a palette knife while a friend paints across the table",
    position: "30% 50%",
  },
  takeItHome: {
    src: paintingWithCoffee,
    alt: "A woman adding finishing touches to a colourful painting",
    position: "35% 50%",
  },
  staffLogin: {
    src: paletteKnifeCloseup,
    alt: "",
  },
});

/** Per-location sets: [cover, square, square]. */
const LOCATION_IMAGES: Record<string, MoodImage[]> = {
  "romeos-house": [IMG.duoLounge, IMG.platter, IMG.finished],
  "sallys-fine-wines-and-spirits": [IMG.dateNight, IMG.figurineHands, IMG.crewCheering],
  "art-i-do-studio": [IMG.splatterRoom, IMG.splatterAction, IMG.friendsLaughing],
};
const LOCATION_DEFAULT = [IMG.crewCheering, IMG.figurineHands, IMG.platter];

const EXPERIENCE_IMAGES: Record<string, MoodImage> = {
  "figurine-painting": IMG.figurineHands,
  "the-splatter-room": IMG.splatterAction,
};

/** Events are matched on their title/slug so new ones get a fitting picture. */
const EVENT_RULES: [RegExp, MoodImage][] = [
  [/valentine|date|love|couple|romance/i, IMG.dateNight],
  [/birthday|bridal|hen|shower|party|celebrat/i, IMG.birthday],
  [/team|corporate|office|company|networking/i, IMG.teamBonding],
  [/splatter/i, IMG.splatterAction],
  [/christmas|gift|festive|xmas|easter|mother|father/i, IMG.finished],
];

/** Uploaded photos first, then bundled images to fill the remaining slots. */
function fill(photos: string[], fallback: MoodImage[], count: number, alt: string): PhotoSource[] {
  const out: PhotoSource[] = photos.slice(0, count).map((src, i) => ({ src, alt: i === 0 ? alt : "" }));
  for (const img of fallback) {
    if (out.length >= count) break;
    out.push({ ...img, alt: out.length === 0 ? img.alt : "" });
  }
  return out;
}

export function locationPhotos(loc: { slug: string; name: string; photos: string[] }): PhotoSource[] {
  return fill(loc.photos, LOCATION_IMAGES[loc.slug] ?? LOCATION_DEFAULT, 3, loc.name);
}

export function experiencePhoto(exp: { slug: string; name: string; photos: string[] }): PhotoSource {
  return fill(exp.photos, [EXPERIENCE_IMAGES[exp.slug] ?? IMG.crewCheering], 1, exp.name)[0];
}

export function eventPhoto(ev: { slug: string; title: string; photos: string[] }): PhotoSource {
  const match = EVENT_RULES.find(([re]) => re.test(`${ev.title} ${ev.slug}`));
  return fill(ev.photos, [match?.[1] ?? IMG.crewCheering], 1, ev.title)[0];
}

/** Shown in the gallery only until the first real photo is uploaded. */
export const ILLUSTRATIVE_GALLERY: (MoodImage & { category: string })[] = [
  { ...IMG.crewCheering, category: "groups" },
  { ...IMG.figurineHands, category: "figurine" },
  { ...IMG.birthday, category: "celebrations" },
  { ...IMG.duoLounge, category: "figurine" },
  { ...IMG.platter, category: "figurine" },
  { ...IMG.teamBonding, category: "private" },
  { ...IMG.finished, category: "figurine" },
  { ...IMG.dateNight, category: "events" },
  { ...IMG.friendsLaughing, category: "groups" },
  { ...IMG.splatterAction, category: "splatter" },
  { ...IMG.splatterRoom, category: "splatter" },
];

/** Served path for Open Graph (social share previews). */
export const OG_IMAGE = { url: "/images/studio/crew-figurines-cheering.jpg", width: 1248, height: 832 };
