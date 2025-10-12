import {
  KonfidentCategory,
  NieKonfidentCategory,
  PrismaClient,
} from "../generated/prisma";

const prisma = new PrismaClient();

const cities = [
  { name: "Warsaw", lat: 52.2297, lng: 21.0122 },
  { name: "Kraków", lat: 50.0647, lng: 19.945 },
  { name: "Wrocław", lat: 51.1079, lng: 17.0385 },
  { name: "Poznań", lat: 52.4064, lng: 16.9252 },
  { name: "Gdańsk", lat: 54.352, lng: 18.6466 },
  { name: "Łódź", lat: 51.7592, lng: 19.456 },
];

const konfidentCategories: KonfidentCategory[] = [
  KonfidentCategory.PARKING_VIOLATION,
  KonfidentCategory.HOMELESS,
  KonfidentCategory.ROBBERY,
  KonfidentCategory.AGRESSIVE_PERSON,
  KonfidentCategory.VANDALISM,
];

const nieKonfidentCategories: NieKonfidentCategory[] = [
  NieKonfidentCategory.POLICE_PATROL,
  NieKonfidentCategory.UNDERCOVER_COPS,
  NieKonfidentCategory.SPEED_CAMERA,
  NieKonfidentCategory.ROADBLOCK,
  NieKonfidentCategory.PARKING_ENFORCEMENT,
];

const firstNames = [
  "Jan",
  "Anna",
  "Piotr",
  "Maria",
  "Krzysztof",
  "Katarzyna",
  "Andrzej",
  "Małgorzata",
  "Tomasz",
  "Agnieszka",
  "Paweł",
  "Barbara",
  "Michał",
  "Ewa",
  "Marcin",
  "Joanna",
  "Jacek",
  "Zofia",
  "Marek",
  "Teresa",
];

const lastNames = [
  "Nowak",
  "Kowalski",
  "Wiśniewski",
  "Wójcik",
  "Kowalczyk",
  "Kamiński",
  "Lewandowski",
  "Zieliński",
  "Szymański",
  "Woźniak",
  "Dąbrowski",
  "Kozłowski",
  "Jankowski",
  "Mazur",
  "Kwiatkowski",
  "Krawczyk",
];

const reportTitles = {
  PARKING_VIOLATION: [
    "Samochód zaparkowany na chodniku",
    "Blokada wyjazdu z garażu",
    "Parking w miejscu dla niepełnosprawnych",
    "Auto na przejściu dla pieszych",
    "Parkowanie na zieleni",
  ],
  HOMELESS: [
    "Osoba bezdomna potrzebująca pomocy",
    "Bezdomny śpiący w bramie",
    "Osoba bezdomna w trudnej sytuacji",
    "Prośba o pomoc dla bezdomnego",
    "Bezdomny w okolicy",
  ],
  ROBBERY: [
    "Kradzież roweru",
    "Włamanie do samochodu",
    "Kradzież torebki",
    "Rozbój na ulicy",
    "Napad na sklep",
  ],
  AGRESSIVE_PERSON: [
    "Agresywna osoba na ulicy",
    "Awantura w miejscu publicznym",
    "Groźby słowne",
    "Niebezpieczne zachowanie",
    "Osoba pod wpływem",
  ],
  VANDALISM: [
    "Wandalizm w parku",
    "Graffiti na budynku",
    "Uszkodzenie mienia",
    "Zniszczone ławki",
    "Pobite szyby",
  ],

  POLICE_PATROL: [
    "Patrol policji w okolicy",
    "Policja na patrolu",
    "Zwiększona obecność policji",
    "Kontrola policyjna",
    "Radiowóz w rejonie",
  ],
  UNDERCOVER_COPS: [
    "Nieoznakowany pojazd policji",
    "Podejrzany o bycie policjantem",
    "Cywilny patrol",
    "Policja w cywilu",
    "Nieoznakowana kontrola",
  ],
  SPEED_CAMERA: [
    "Fotoradar na drodze",
    "Kamera kontroli prędkości",
    "Mobilny pomiar prędkości",
    "Radar przy drodze",
    "Kontrola prędkości",
  ],
  ROADBLOCK: [
    "Blokada drogowa",
    "Kontrola drogowa",
    "Policja zatrzymuje pojazdy",
    "Kordon policyjny",
    "Zamknięta droga przez policję",
  ],
  PARKING_ENFORCEMENT: [
    "Kontrola opłat parkingowych",
    "Straż miejska sprawdza parkingi",
    "Kontrola parkowania",
    "Odholowywanie pojazdów",
    "Mandaty za parkowanie",
  ],
};

const streetTypes = ["ul.", "al.", "pl."];
const streetNames = [
  "Marszałkowska",
  "Złota",
  "Piękna",
  "Długa",
  "Krótka",
  "Nowa",
  "Stara",
  "Centralna",
  "Główna",
  "Rynek",
  "Zamkowa",
  "Kwiatowa",
  "Polna",
  "Leśna",
  "Słoneczna",
  "Akacjowa",
  "Kościelna",
  "Sportowa",
];

const notes = [
  "Proszę o szybką interwencję.",
  "To już trzeci raz w tym miesiącu.",
  "Sytuacja wymaga natychmiastowej uwagi.",
  "Widziałem to dziś rano.",
  "Dzieje się to regularnie.",
  "Potrzebna pomoc służb.",
  "Bardzo niebezpieczna sytuacja.",
  "Proszę o weryfikację.",
  "Może to być fałszywy alarm, ale lepiej sprawdzić.",
  "Świadkowie są dostępni.",
  null,
  null,
];

const commentContents = [
  "Potwierdzam, widziałem to samo.",
  "Czy ktoś już zgłosił to na policję?",
  "Dziękuję za informację!",
  "To bardzo ważne, trzeba zareagować.",
  "Mam podobne doświadczenia w tej okolicy.",
  "Czy służby już interweniowały?",
  "Aktualizacja: sytuacja się poprawiła.",
  "Niestety, problem nadal występuje.",
  "Świetnie, że ktoś to zgłosił.",
  "Potrzebuję więcej informacji.",
  "Czy mogę jakoś pomóc?",
  "To skandal, że nikt nie reaguje!",
  "W pełni popieram to zgłoszenie.",
  "Może to nie jest takie pilne?",
  "Byłem tam wczoraj, faktycznie jest problem.",
];

function randomElement<T>(array: T[]): T {
  return array[Math.floor(Math.random() * array.length)];
}

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function getRandomFloat(min: number, max: number): number {
  return Math.random() * (max - min) + min;
}

function generateNearbyCoordinates(centerLat: number, centerLng: number) {
  const latOffset = getRandomFloat(-0.05, 0.05);
  const lngOffset = getRandomFloat(-0.08, 0.08);

  return {
    latitude: centerLat + latOffset,
    longitude: centerLng + lngOffset,
  };
}

function generateEmail(firstName: string, lastName: string): string {
  const domains = ["gmail.com", "wp.pl", "onet.pl", "interia.pl", "o2.pl"];
  const name = firstName.toLowerCase();
  const surname = lastName.toLowerCase();
  return `${name}.${surname}${randomInt(1, 999).toString()}@${randomElement(domains)}`;
}

function generateReport(city: (typeof cities)[0]) {
  const isKonfident = Math.random() > 0.5;

  const firstName = randomElement(firstNames);
  const lastName = randomElement(lastNames);
  const streetType = randomElement(streetTypes);
  const streetName = randomElement(streetNames);
  const streetNumber = randomInt(1, 200);

  const daysAgo = randomInt(0, 90);
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  date.setHours(randomInt(0, 23), randomInt(0, 59), 0, 0);

  let konfidentCategory: KonfidentCategory | null = null;
  let nieKonfidentCategory: NieKonfidentCategory | null = null;
  let title: string;

  if (isKonfident) {
    konfidentCategory = randomElement(konfidentCategories);
    title = randomElement(reportTitles[konfidentCategory]);
  } else {
    nieKonfidentCategory = randomElement(nieKonfidentCategories);
    title = randomElement(reportTitles[nieKonfidentCategory]);
  }

  const postalCode = `${randomInt(10, 99).toString()}-${randomInt(100, 999).toString()}`;

  const coords = generateNearbyCoordinates(city.lat, city.lng);

  return {
    email: generateEmail(firstName, lastName),
    title,
    konfident: isKonfident,
    nickname:
      Math.random() > 0.3
        ? `${firstName}${randomInt(1, 999).toString()}`
        : null,
    firstName,
    lastName,
    city: city.name,
    street: `${streetType} ${streetName} ${streetNumber.toString()}`,
    postalCode,
    latitude: coords.latitude,
    longitude: coords.longitude,
    date,
    konfidentCategory,
    nieKonfidentCategory: isKonfident ? null : nieKonfidentCategory,
    note: randomElement(notes),
    upvotes: randomInt(0, 50),
    downvotes: randomInt(0, 20),
  };
}

function generateComment(reportCreatedAt: Date) {
  const firstName = randomElement(firstNames);
  const lastName = randomElement(lastNames);

  const reportTime = reportCreatedAt.getTime();
  const now = Date.now();
  const commentTime = reportTime + Math.random() * (now - reportTime);
  const commentDate = new Date(commentTime);

  return {
    email: generateEmail(firstName, lastName),
    firstName,
    lastName,
    nickname:
      Math.random() > 0.4
        ? `${firstName}${randomInt(1, 999).toString()}`
        : null,
    content: randomElement(commentContents),
    createdAt: commentDate,
  };
}

async function main() {
  console.warn("Cleaning existing data...");
  await prisma.comment.deleteMany();
  await prisma.report.deleteMany();

  console.warn("Creating reports for major Polish cities...");

  for (const city of cities) {
    console.warn(`Creating 500 reports for ${city.name}...`);

    for (let index = 0; index < 500; index++) {
      const reportData = generateReport(city);

      const report = await prisma.report.create({
        data: reportData,
      });

      const numberComments = randomInt(0, 5);
      const comments = Array.from({ length: numberComments }, () =>
        generateComment(report.createdAt),
      );

      if (comments.length > 0) {
        await prisma.comment.createMany({
          data: comments.map((comment) => ({
            ...comment,
            reportId: report.id,
          })),
        });
      }
    }
  }

  const totalReports = await prisma.report.count();
  const totalComments = await prisma.comment.count();

  console.warn(
    `Successfully created ${totalReports.toString()} reports and ${totalComments.toString()} comments!`,
  );

  console.warn("Seed completed successfully!");
}

main()
  .catch((error: unknown) => {
    console.error("Error seeding database:", error);
    throw error;
  })
  .finally(() => {
    void prisma.$disconnect();
  });
