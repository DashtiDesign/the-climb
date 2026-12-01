export const PARTY_WORDS = [
  "PARTY", "DANCE", "MUSIC", "PIZZA", "GAMES", "LAUGH", "CROWN", "CHAOS", "DICE", "CANDY",
  "DISCO", "SNACK", "CHEER", "FUNNY", "SMILE", "TOAST", "BINGO", "PRIZE", "GUEST", "CLOWN",
  "TICKET", "WINNER", "SPLASH", "PUZZLE", "RIDDLE", "JUGGLE", "GIGGLE", "BALLOON", "CARNIVAL",
  "KARAOKE", "PICNIC", "POPCORN", "CONFETTI", "SPARKLE", "TROPHY", "MASK", "CAKE", "JOKE",
];

export const EMOJI_PUZZLES: Array<{ emoji: string; answer: string; decoys: string[] }> = [
  { emoji: "🌧️🐱🐶", answer: "Raining cats and dogs", decoys: ["Pet shop", "Wet weekend", "Cloudy zoo"] },
  { emoji: "🍎👁️", answer: "Apple of my eye", decoys: ["Fruit salad", "Eye doctor", "Big Apple"] },
  { emoji: "🧊🔨", answer: "Break the ice", decoys: ["Cold hands", "Ice cream", "Hammer time"] },
  { emoji: "⏰🏃", answer: "Running late", decoys: ["Wake up call", "Fast food", "Night run"] },
  { emoji: "🐘🏠", answer: "Elephant in the room", decoys: ["Big house", "Zoo keeper", "Home sweet home"] },
  { emoji: "🔥🏠", answer: "House on fire", decoys: ["Warm welcome", "Hot dog", "Fire drill"] },
  { emoji: "💔", answer: "Heartbreak", decoys: ["Love letter", "Half time", "Red card"] },
  { emoji: "🌙🍯", answer: "Honeymoon", decoys: ["Night snack", "Sweet dreams", "Moonwalk"] },
  { emoji: "⭐🐟", answer: "Starfish", decoys: ["Fish and chips", "Shooting star", "Goldfish"] },
  { emoji: "🦋🤰", answer: "Butterflies in your stomach", decoys: ["Spring time", "Baby shower", "Garden party"] },
  { emoji: "☀️🌻", answer: "Sunflower", decoys: ["Hot day", "Flower power", "Sunrise"] },
  { emoji: "🍰🚶", answer: "Cakewalk", decoys: ["Birthday party", "Sweet tooth", "Bake off"] },
  { emoji: "🐝🦵", answer: "Bee's knees", decoys: ["Honey trap", "Leg day", "Busy bee"] },
  { emoji: "🧠🌪️", answer: "Brainstorm", decoys: ["Headache", "Mind reader", "Big idea"] },
  { emoji: "👀🍿", answer: "Watching a movie", decoys: ["Corn field", "Snack time", "Eye pop"] },
  { emoji: "🍳🔥", answer: "Out of the frying pan into the fire", decoys: ["Breakfast", "Hot sauce", "Cooking show"] },
  { emoji: "🐍✈️", answer: "Snakes on a plane", decoys: ["Pet travel", "Desert flight", "Zoo trip"] },
  { emoji: "🌊🏄", answer: "Catch a wave", decoys: ["Swimming pool", "Beach towel", "Sea food"] },
  { emoji: "🎂🕯️", answer: "Make a wish", decoys: ["Candle light", "Bake sale", "Power cut"] },
  { emoji: "🐔🥚❓", answer: "Chicken or the egg", decoys: ["Breakfast order", "Farm life", "Easter hunt"] },
];

export const INK_COLORS = [
  { id: "red", name: "Red", hex: "#ff4d4d" },
  { id: "blue", name: "Blue", hex: "#4f9bff" },
  { id: "green", name: "Green", hex: "#3ddc6a" },
  { id: "yellow", name: "Yellow", hex: "#ffd23d" },
] as const;
