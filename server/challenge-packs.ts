// Server-only answer keys. Each index identifies an entire playable turn at any tier.
import type { Tier } from "../shared/renderer-contract";

export const spectra = [
  ["Cheap", "Expensive"], ["Easy to cook", "Difficult to cook"], ["Boring", "Exciting"],
  ["Everyday", "Once in a lifetime"], ["Silent", "Loud"],
];
export const quickfire = [
  "Things you might pack for a beach day", "Things you can hear in a busy souq",
  "Things that go missing around the house", "Things served at a breakfast buffet", "Reasons someone might miss a bus",
];

// Each entry is a reviewed common phrase; the builder checks every join.
export const chainPhrases = [
  ["coffee shop", "shop window", "window seat", "seat belt", "belt buckle", "buckle up", "up close"],
  ["ice cream", "cream cheese", "cheese board", "board game", "game night", "night light", "light switch"],
  ["bus stop", "stop sign", "sign language", "language barrier", "barrier reef", "reef shark", "shark tooth"],
  ["book club", "club sandwich", "sandwich bag", "bag check", "check mark", "mark down", "down payment"],
  ["rain water", "water bottle", "bottle neck", "neck tie", "tie break", "break dance", "dance floor"],
];
export function chainWords(phrases: string[]): string[] {
  const words: string[] = [];
  for (const phrase of phrases) {
    const [a, b, ...extra] = phrase.split(" ");
    if (!a || !b || extra.length || (words.length && words.at(-1) !== a)) throw Error("Invalid adjacent pair: " + phrase);
    if (!words.length) words.push(a);
    words.push(b);
  }
  return words;
}
export const charades = [
  ["Brushing your teeth", "Riding a camel", "Flying a kite", "Opening a stubborn jar", "Ice skating", "Walking a dog", "Peeling a banana", "Casting a fishing rod", "Blowing up a balloon", "Using chopsticks"],
  ["Hailing a taxi", "A penguin walking", "Squeezing a lemon", "Taking a selfie", "A goalkeeper", "Changing a light bulb", "Playing the violin", "Wrapping a gift", "Jumping rope", "Making a sandcastle"],
  ["Riding a roller coaster", "Stirring soup", "A flamingo", "Throwing a frisbee", "Ironing a shirt", "Typing on a keyboard", "Swimming underwater", "Bowling", "A wind-up toy", "Reading a map"],
  ["A robot dancing", "Catching a butterfly", "Tying shoelaces", "Shooting a basketball", "Climbing a ladder", "Playing the drums", "Using an umbrella", "Balancing on a tightrope", "Conducting an orchestra", "Juggling"],
  ["Carrying a heavy suitcase", "A crab", "Rowing a boat", "Folding a paper plane", "Taking a penalty kick", "Mopping a floor", "Riding a seesaw", "Sneezing", "Hammering a nail", "Walking in flippers"],
];

// Target followed by five forbidden words. Tiers use the first two, three or five.
export const taboo = [
  ["Shawarma|chicken|bread|garlic|wrap|meat", "Elevator|lift|floor|button|building|up", "Pineapple|fruit|yellow|spiky|tropical|juice", "Compass|north|direction|needle|map|south", "Popcorn|cinema|corn|butter|movie|snack", "Suitcase|travel|airport|luggage|pack|wheels"],
  ["Lighthouse|sea|light|ship|tower|coast", "Backpack|bag|school|carry|straps|shoulder", "Falcon|bird|fly|wing|hunt|talon", "Calendar|date|month|year|day|week", "Volcano|lava|eruption|mountain|ash|hot", "Sandwich|bread|slice|lunch|filling|toast"],
  ["Bicycle|wheel|pedal|ride|handlebar|seat", "Library|book|read|quiet|borrow|shelf", "Watermelon|fruit|green|seed|summer|pink", "Blanket|warm|bed|cover|sleep|wool", "Paintbrush|paint|art|bristle|canvas|color", "Suit|jacket|tie|formal|trousers|wedding"],
  ["Mirror|reflection|glass|look|face|wall", "Turtle|shell|slow|reptile|sea|tortoise", "Teapot|tea|pour|spout|hot|kettle", "Drum|stick|beat|music|rhythm|band", "Palm tree|date|coconut|leaf|trunk|oasis", "Scissors|cut|blade|paper|pair|sharp"],
  ["Pearl|oyster|shell|necklace|diver|jewel", "Airport|plane|flight|runway|travel|terminal", "Honey|bee|sweet|hive|golden|sticky", "Piano|key|music|string|pedal|instrument", "Telescope|star|space|lens|sky|look", "Stadium|crowd|sport|seat|match|field"],
].map(pack => pack.map(card => card.split("|")));

type ThreeLevels<T> = Record<Tier, T>;
export interface Question { question: string; answer: string; alternatives?: string; options?: string[] }
const question = (q: string, a: string, alternatives?: string): Question => ({ question: q, answer: a, alternatives });
const choice = (q: string, answer: string, options: string[]): Question => ({ question: q, answer, options });
export const trivia: ThreeLevels<Question[]>[] = [
  {
    GREEN: [choice("Which planet is called the Red Planet?", "Mars", ["Venus", "Mars", "Jupiter"]), choice("What is the capital of Bahrain?", "Manama", ["Doha", "Muscat", "Manama"]), choice("In which sport is a shuttlecock used?", "Badminton", ["Badminton", "Squash", "Tennis"])],
    YELLOW: [question("Which instrument has black and white keys and hammers that strike strings?", "Piano"), question("Which sea separates northeastern Africa from the Arabian Peninsula?", "Red Sea"), question("What is the name for a triangle with three equal sides?", "Equilateral triangle", "Equilateral")],
    RED: [question("Which chemical element has the symbol W?", "Tungsten", "Wolfram"), question("Which composer wrote The Four Seasons violin concertos?", "Antonio Vivaldi", "Vivaldi"), question("What strait connects the Gulf of Oman to the Persian Gulf?", "Strait of Hormuz", "Hormuz"), question("Which moon of Saturn has a dense nitrogen atmosphere?", "Titan")],
  }, {
    GREEN: [choice("Which ocean is the largest?", "Pacific", ["Atlantic", "Pacific", "Indian"]), choice("What is a group of wolves commonly called?", "A pack", ["A flock", "A school", "A pack"]), choice("Which film features the sisters Anna and Elsa?", "Frozen", ["Frozen", "Moana", "Tangled"])],
    YELLOW: [question("Which country has Kyoto and Osaka?", "Japan"), question("In football, what color card sends a player off?", "Red"), question("What is the chemical symbol for gold?", "Au")],
    RED: [question("Which artist painted The Persistence of Memory, featuring melting clocks?", "Salvador Dalí", "Dalí"), question("Which ocean contains the Mariana Trench?", "Pacific Ocean", "Pacific"), question("Which instrument measures atmospheric pressure?", "Barometer"), question("What is the largest of Jupiter's moons?", "Ganymede")],
  }, {
    GREEN: [choice("Which animal is known for black and white stripes?", "Zebra", ["Zebra", "Giraffe", "Camel"]), choice("Which city is home to the Burj Khalifa?", "Dubai", ["Manama", "Dubai", "Doha"]), choice("What shape is a standard football pitch?", "Rectangle", ["Circle", "Triangle", "Rectangle"])],
    YELLOW: [question("What is the smallest prime number?", "2", "Two"), question("Which country is home to the ancient city of Petra?", "Jordan"), question("What musical instrument does a piper blow into in a Scottish pipe band?", "Bagpipes")],
    RED: [question("Which layer of Earth's atmosphere contains most of the ozone layer?", "Stratosphere"), question("Which ancient civilization built Machu Picchu?", "Inca", "Incas or Incan civilization"), question("Which chess piece is allowed to jump over other pieces in an ordinary move?", "Knight"), question("What is the SI unit of electrical capacitance?", "Farad")],
  }, {
    GREEN: [choice("Which season follows summer?", "Autumn", ["Spring", "Autumn", "Winter"]), choice("Which game uses kings, bishops and pawns?", "Chess", ["Chess", "Dominoes", "Backgammon"]), choice("Which fruit grows on a date palm?", "Dates", ["Olives", "Figs", "Dates"])],
    YELLOW: [question("What is the capital of Oman?", "Muscat", "Masqat"), question("Which egg-laying Australian mammal has a duck-like bill?", "Platypus"), question("How many sides does a hexagon have?", "6", "Six")],
    RED: [question("What is the name of the scale used to rank mineral hardness from 1 to 10?", "Mohs scale", "Mohs"), question("Which mathematical constant is the ratio of a circle's circumference to its diameter?", "Pi", "π"), question("Which language was the novel Don Quixote originally written in?", "Spanish", "Castilian"), question("Which branch of mathematics studies properties preserved by continuous deformation?", "Topology")],
  }, {
    GREEN: [choice("Which sport uses a hoop and a backboard?", "Basketball", ["Volleyball", "Basketball", "Handball"]), choice("What is the main ingredient in hummus?", "Chickpeas", ["Potatoes", "Lentils", "Chickpeas"]), choice("Which character loses a glass slipper?", "Cinderella", ["Cinderella", "Belle", "Ariel"])],
    YELLOW: [question("Which large island country lies off the southeast coast of Africa?", "Madagascar"), question("What is the largest organ of the human body?", "Skin"), question("What is the currency of Bahrain?", "Bahraini dinar", "Dinar or BHD")],
    RED: [question("Which physicist gave his name to the SI unit of magnetic flux density?", "Nikola Tesla", "Tesla"), question("Which modern country contains the ruins of Persepolis?", "Iran"), question("What is the name of the lowest female classical singing voice?", "Contralto"), question("Which Greek letter denotes wavelength in physics?", "Lambda", "λ")],
  },
];

export interface Photo { files: string[]; answer: string; credit: string; level: "easy" | "hard" }
// Easy subjects serve Green and Yellow. Hard subjects are misleading close-ups for Red,
// shot at 4K so the first crop can be about a tenth of the frame and stay sharp.
export const photos: Photo[] = [
  { files: ["5db25e95c441b1ebf1ab", "49f8d8d58a84e9c49ac1", "f574483d8bdd2d8699c8", "130feb9232b4c620461e"], answer: "A strawberry", credit: "Generated for The Climb with GPT Image 2.6 via Figma Weave", level: "easy" },
  { files: ["5bef8f7f3427bb86d6dc", "038c5cca73a6e7a8253c", "521533df0fcfd07801dd", "b18eefefc673f9df495b"], answer: "A pineapple", credit: "Generated for The Climb with GPT Image 2.6 via Figma Weave", level: "easy" },
  { files: ["681245ad1a1e79fb46fb", "304f47be4af016c0c442", "b1c40212360e1e35022b", "03ab75d40e80b5baf1ca"], answer: "A tennis ball", credit: "Generated for The Climb with GPT Image 2.6 via Figma Weave", level: "easy" },
  { files: ["cd94cd66c2a2e83d4c2c", "5987fae2a6c72ca36f06", "ebec4091d357ad35b40e", "1d7c212610dd3e1836cc"], answer: "An Arabic coffee pot (dallah)", credit: "Generated for The Climb with GPT Image 2.6 via Figma Weave", level: "easy" },
  { files: ["ea08f9a6f4f2d06494ac", "2eca486f414b8aaccd30", "ac358873d194db3f869f", "ee7c0cf3649e0c256805"], answer: "A peacock feather", credit: "Generated for The Climb with GPT Image 2.6 via Figma Weave", level: "easy" },
  { files: ["01613067734d46690ccc", "1cbc3ed40bd4b99d31f3", "af13bf5cb1cb86ea898e", "f04bf7b98ef776f07d5e"], answer: "A golf ball", credit: "Generated for The Climb with GPT Image 2.6 via Figma Weave", level: "hard" },
  { files: ["6c183165c4f0f1f3b707", "861a2763ca41be9b58da", "2112572a49396eb4840e", "51fc785804ec0600e4fe"], answer: "A kiwi fruit", credit: "Generated for The Climb with GPT Image 2.6 via Figma Weave", level: "hard" },
  { files: ["fec97455682c21cde617", "0faee41d8adb9aa637ec", "4693e491af930da973a8", "dd83ea5ab596b5006dd2"], answer: "Bubble wrap", credit: "Generated for The Climb with GPT Image 2.6 via Figma Weave", level: "hard" },
  { files: ["ae93bd87d33a12e6e6af", "2cec588f2225e332b42a", "9726aef72862bf66becd", "2c761ca75274bb6a8256"], answer: "A kitchen sponge", credit: "Generated for The Climb with GPT Image 2.6 via Figma Weave", level: "hard" },
  { files: ["09668a2e72db26863205", "e0250498abe3ac455402", "07b569417d47dee703e2", "cde90245198dab144109"], answer: "A cheese grater", credit: "Generated for The Climb with GPT Image 2.6 via Figma Weave", level: "hard" },
  { files: ["b418c7ca992f5dd593e8", "3af6eeb74003f2309b69", "202219f3932f8caef749", "949988b591e2f8898019"], answer: "A zip", credit: "Generated for The Climb with GPT Image 2.6 via Figma Weave", level: "hard" },
  { files: ["4a7d8d9467db581498b4", "275aadf581b68062e068", "ae0f398331c082c695da", "36b36a6f1ae8b65c302d"], answer: "A toothbrush", credit: "Generated for The Climb with GPT Image 2.6 via Figma Weave", level: "hard" },
  { files: ["a8589b88ccf63b378cba", "520c762317584cd24b5a", "b60f1c2ff6b5a345bb72", "6ed293eaa721f2651306"], answer: "A sesame burger bun", credit: "Generated for The Climb with GPT Image 2.6 via Figma Weave", level: "hard" },
  { files: ["92cf57b9e146ec602193", "bff741d1031b7f752bf7", "67548c97314fbf0eb865", "30633429bd27020655c6"], answer: "A pine cone", credit: "Generated for The Climb with GPT Image 2.6 via Figma Weave", level: "hard" },
  { files: ["763dda7e2d74811c4b1b", "02eb890fc4803fe1c6fa", "03a6e1f7a966bd3854bd", "33054d0e673e6436c8b7"], answer: "Dates (the fruit)", credit: "Generated for The Climb with GPT Image 2.6 via Figma Weave", level: "hard" },
];
// Crops run from the tightest detail (index 0) to the full photograph (index 3). File names are
// random so the answer never appears in a public image URL.

interface SetOfFour { words: string[]; answer: string }
const set = (words: string, answer: string): SetOfFour => ({ words: words.split("|"), answer });
export const connections: ThreeLevels<SetOfFour[]>[] = [
  { GREEN: [set("Mercury|Venus|Mars|Saturn", "Planets in our Solar System")], YELLOW: [set("Soprano|Alto|Tenor|Bass", "Singing voice ranges"), set("Radius|Diameter|Arc|Chord", "Features of a circle")], RED: [set("Hammer|Stirrup|Anvil|Cochlea", "Structures in the human ear"), set("King|Emperor|Rockhopper|Macaroni", "Each names a kind of penguin")] },
  { GREEN: [set("Rose|Tulip|Daisy|Lily", "Flowers")], YELLOW: [set("Bahrain|Oman|Kuwait|Qatar", "GCC member states"), set("Serve|Deuce|Ace|Love", "Terms used in tennis")], RED: [set("Pound|Hash|Sharp|Number", "Names associated with the # sign; accept informal sharp"), set("Hydra|Leo|Orion|Lyra", "Officially recognized constellations")] },
  { GREEN: [set("Blue|Humpback|Sperm|Beluga", "Types of whale")], YELLOW: [set("Bishop|Knight|Rook|Pawn", "Chess pieces"), set("Bow|Stern|Port|Starboard", "Directions or positions on a boat")], RED: [set("Atlas|Axis|Lumbar|Thoracic", "Both named vertebrae and regions of the spine"), set("Colon|Comma|Dash|Period", "Punctuation marks")] },
  { GREEN: [set("Triangle|Square|Pentagon|Hexagon", "Polygons with increasing side counts")], YELLOW: [set("Cumin|Cardamom|Saffron|Turmeric", "Spices"), set("Violin|Viola|Cello|Double bass", "Bowed string instruments")], RED: [set("Echo|Foxtrot|Oscar|Tango", "NATO spelling alphabet code words"), set("Java|Flores|Bali|Sumatra", "Islands in Indonesia")] },
  { GREEN: [set("Hinge|Handle|Lock|Knocker", "Parts or fittings of a door")], YELLOW: [set("Koi|Trout|Perch|Carp", "Freshwater fish"), set("Quarter|Full|Crescent|Gibbous", "Moon phases")], RED: [set("Mercury|Iodine|Bromine|Neon", "Chemical elements; accept periodic table entries"), set("Crawl|Butterfly|Breast|Back", "Swimming strokes; accept front crawl, butterfly, breaststroke and backstroke")] },
];

interface Estimate { question: string; answer: number; unit: string; basis: string }
const estimate = (question: string, answer: number, unit: string, basis: string): Estimate => ({question, answer, unit, basis});
export const estimates: ThreeLevels<Estimate>[] = [
  { GREEN: estimate("How many minutes are in one week?", 10080, "minutes", "7 × 24 × 60"), YELLOW: estimate("How many squares of every size are on a standard 8×8 chessboard?", 204, "squares", "1² + 2² + … + 8²"), RED: estimate("How many seconds are in a non-leap year?", 31536000, "seconds", "365 × 24 × 60 × 60") },
  { GREEN: estimate("How many keys are on a standard modern piano?", 88, "keys", "52 white and 36 black keys"), YELLOW: estimate("How many black keys are on an 88-key piano?", 36, "keys", "Seven full groups of five plus one"), RED: estimate("How many different pairs can a group of 24 people form?", 276, "pairs", "24 × 23 ÷ 2") },
  { GREEN: estimate("How many cards are in two standard decks without jokers?", 104, "cards", "2 × 52"), YELLOW: estimate("How many dots are there on all six faces of a standard die?", 21, "dots", "1 + 2 + 3 + 4 + 5 + 6"), RED: estimate("How many dots are on a complete double-six domino set?", 168, "dots", "Each number 0–6 occurs on eight tile ends; 8 × 21") },
  { GREEN: estimate("How many hours are in one week?", 168, "hours", "7 × 24"), YELLOW: estimate("How many seconds are in a 90-minute football match, excluding added time and breaks?", 5400, "seconds", "90 × 60"), RED: estimate("What is the official marathon distance in metres?", 42195, "metres", "World Athletics standard road race distance, 42.195 km") },
  { GREEN: estimate("How many pieces start on a chessboard, counting both sides?", 32, "pieces", "16 per side"), YELLOW: estimate("How many centimetres tall is a regulation basketball hoop, to the nearest centimetre?", 305, "centimetres", "FIBA Official Basketball Rules, 3.05 m above the floor"), RED: estimate("How many distinct three-letter codes can be made using A through Z, repeats allowed?", 17576, "codes", "26 × 26 × 26") },
];
export const auctionCategories: ThreeLevels<string>[] = [
  { GREEN: "Countries", YELLOW: "Countries in Africa", RED: "Landlocked countries" },
  { GREEN: "Foods", YELLOW: "Foods commonly eaten for breakfast", RED: "Foods beginning with B" },
  { GREEN: "Animals", YELLOW: "Animals that live in the ocean", RED: "Mammals native to Africa" },
  { GREEN: "Sports", YELLOW: "Sports played using a ball", RED: "Olympic sports contested on water or ice" },
  { GREEN: "Things in a home", YELLOW: "Things kept in a kitchen drawer", RED: "Household objects commonly sold in pairs" },
];
export const battleCategories: ThreeLevels<string>[] = [
  { GREEN: "Things in a supermarket", YELLOW: "Things in a bakery", RED: "Baked goods whose names begin with B or C" },
  { GREEN: "Places in a city", YELLOW: "Places you might visit on holiday", RED: "Capital cities in Asia" },
  { GREEN: "Things in a Bahraini household", YELLOW: "Ingredients in a spice cupboard", RED: "Herbs or spices beginning with C" },
  { GREEN: "Jobs", YELLOW: "Jobs in a hospital", RED: "Jobs in film end credits" },
  { GREEN: "Ways to travel", YELLOW: "Vehicles with wheels", RED: "Named types of boats and ships" },
];

interface ComparisonPack { basis: string; unit: string; source: string; items: [string, number][] }
export const comparisons: ComparisonPack[] = [
  { basis: "Planetary mean radius", unit: "km", source: "NASA / NSSDC Planetary Fact Sheets; mean volumetric radius rounded to the nearest km", items: [["Mars",3390],["Jupiter",69911],["Earth",6371],["Venus",6052],["Neptune",24622],["Mercury",2440],["Uranus",25362],["Saturn",58232]] },
  { basis: "Atomic number", unit: "protons", source: "IUPAC Periodic Table of the Elements", items: [["Carbon",6],["Gold",79],["Oxygen",8],["Helium",2],["Iron",26],["Silver",47],["Hydrogen",1],["Neon",10],["Copper",29]] },
  { basis: "Stars on the national flag (2024 designs)", unit: "stars", source: "CIA World Factbook 2024 archived country flag descriptions", items: [["Brazil",27],["Singapore",5],["Australia",6],["New Zealand",4],["United States",50],["Vietnam",1],["Venezuela",8],["Philippines",3]] },
  { basis: "Number of sides of a polygon", unit: "sides", source: "Standard Euclidean polygon definitions", items: [["Hexagon",6],["Decagon",10],["Triangle",3],["Pentagon",5],["Quadrilateral",4],["Octagon",8],["Dodecagon",12],["Heptagon",7],["Nonagon",9]] },
  { basis: "Length in metres, by exact unit definition", unit: "m", source: "NIST Handbook 44, Appendix C; international nautical mile = 1,852 m", items: [["One yard",0.9144],["One mile",1609.344],["One centimetre",0.01],["One inch",0.0254],["One kilometre",1000],["One foot",0.3048],["One nautical mile",1852],["One millimetre",0.001]] },
];
