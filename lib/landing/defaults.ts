import type { Block } from "./blocks";

/**
 * Default content for the public marketing site (ADR-0006).
 *
 * They are the fallback the public renderer uses when no DB row exists yet, and
 * the starting content the admin editor loads the first time the `home` page is
 * opened (or when the operator clicks "Load AEI template").
 */

const L = (en: string, hy: string) => ({ en, hy });

/** Placeholder photos (shown B&W with a purple tint). Replace from Admin → Website → Home → Hero. */
const PLACEHOLDER_PHOTOS = [
  "https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=900&q=70",
  "https://images.unsplash.com/photo-1522202176988-66273c2fd55f?auto=format&fit=crop&w=900&q=70",
  "https://images.unsplash.com/photo-1503676260728-1c00da094a0b?auto=format&fit=crop&w=900&q=70",
];

/**
 * The AEI-branded landing page (Dasavandir.org, powered by Armenia Education Initiative).
 * Used when no `home` row is saved yet, and by the editor's "Load AEI template" button.
 */
/** The AEI educators shown in "Our educators" (Admin → educators section → "Load AEI educators"). */
export const AEI_EDUCATORS = (
    [
    ["Alberta Piroeva", "Ալբերտա Պիրոևա", "Managing Director of Learning and Initiatives, AEI", "Ուսուցման և նախաձեռնությունների գործադիր տնօրեն, AEI"],
    ["Ani Mkrtchyan", "Անի Մկրտչյան", "Head of “Seroond” School Turnaround Program", "«Սերունդ» դպրոցների վերափոխման ծրագրի ղեկավար"],
    ["Anna Khachyan", "Աննա Խաչյան", "Master's Program Lead, AEI", "Մագիստրոսական ծրագրի ղեկավար, AEI"],
    ["Mariam Aleksanyan", "Մարիամ Ալեքսանյան", "Learning Design Manager", "Ուսումնական դիզայնի մենեջեր"],
    ["Tamara Grigoryan", "Թամարա Գրիգորյան", "Leadership Development Manager", "Առաջնորդության զարգացման մենեջեր"],
    ["Vahe Hovsepyan", "Վահե Հովսեփյան", "Leadership Development Manager", "Առաջնորդության զարգացման մենեջեր"],
    ["Margarita Khamoyan", "Մարգարիտա Խամոյան", "Head of Teacher-Leadership Program", "«Ուսուցիչ-առաջնորդ» ծրագրի ղեկավար"],
    ["Narek Antonyan", "Նարեկ Անտոնյան", "Senior School Transformation Manager", "Դպրոցների վերափոխման ավագ մենեջեր"],
    ["Gayane Khalatyan", "Գայանե Խալաթյան", "Leadership Development Manager", "Առաջնորդության զարգացման մենեջեր"],
    ["Narine Vardanyan", "Նարինե Վարդանյան", "Leadership Development Manager", "Առաջնորդության զարգացման մենեջեր"],
    ] as const
  ).map(([en, hy, roleEn, roleHy]) => ({
    name: L(en, hy),
    role: L(roleEn, roleHy),
    bio: L("", ""),
    // Photos ship with the site: public/educators/<first-last>.jpg
    photo: `/educators/${en.toLowerCase().replace(/ /g, "-")}.jpg`,
  }));

export const DEFAULT_HOME_BLOCKS: Block[] = [
  {
    id: "home-hero",
    type: "hero",
    visible: true,
    data: {
      tag: L("Armenia's all-in-one learning & assessment platform", "Հայաստանի համապարփակ ուսումնառության և գնահատման հարթակ"),
      title: L("Learn boldly.", "Սովորիր համարձակ։"),
      titleAccent: L("Teach brilliantly.", "Դասավանդիր փայլուն։"),
      desc: L(
        "Learn, get assessed and get certified — all in one place. Courses with an AI tutor in every lesson, rubric-based assessment and certificates that matter, built on a decade of transforming classrooms across Armenia.",
        "Սովորեք, անցեք գնահատում և ստացեք հավաստագիր՝ մեկ վայրում։ Դասընթացներ՝ AI ուսուցչով յուրաքանչյուր դասում, չափանիշների վրա հիմնված գնահատում և արժեքավոր հավաստագրեր՝ ստեղծված Հայաստանի դասարանները փոխակերպելու տասնամյա փորձի հիման վրա։",
      ),
      primary: { label: L("Explore courses →", "Դիտել դասընթացները →"), action: "link", href: "/#courses" },
      secondary: { label: L("Create free account", "Ստեղծել անվճար հաշիվ"), action: "signup", href: "" },
      bgColor: "#272626",
      accentColor: "#7000E3",
      badge: L("AI tutor in every lesson", "AI ուսուցիչ յուրաքանչյուր դասում"),
      images: PLACEHOLDER_PHOTOS,
    },
  },
  {
    id: "home-marquee",
    type: "marquee",
    visible: true,
    data: {
      bgColor: "#EF5F10",
      textColor: "#272626",
      items: [
        L("AI tutor", "AI ուսուցիչ"),
        L("Certificates", "Հավաստագրեր"),
        L("Real classrooms", "Իրական դասարաններ"),
        L("Expert feedback", "Փորձագիտական արձագանք"),
        L("Learn anywhere", "Սովորիր ամենուր"),
        L("Made in Armenia", "Ստեղծված Հայաստանում"),
      ],
    },
  },
  {
    id: "home-about",
    type: "about",
    visible: true,
    anchor: "about",
    data: {
      eyebrow: L("About Dasavandir.org", "Dasavandir.org-ի մասին"),
      title: L("Armenia's all-in-one", "Հայաստանի համապարփակ"),
      titleAccent: L("learning & assessment platform", "ուսումնառության և գնահատման հարթակ"),
      desc: L(
        "Dasavandir.org brings everything a learner, teacher or school needs into one place: courses, practice, assessment, feedback and certification — in Armenian and English, on any device.",
        "Dasavandir.org-ը մեկ վայրում է համախմբում այն ամենը, ինչ անհրաժեշտ է սովորողին, ուսուցչին կամ դպրոցին՝ դասընթացներ, պրակտիկա, գնահատում, արձագանք և հավաստագրում՝ հայերեն և անգլերեն, ցանկացած սարքից։",
      ),
      image: "https://images.unsplash.com/photo-1524178232363-1fb2b075b655?auto=format&fit=crop&w=1000&q=70",
      bgColor: "#FFFFFF",
      pillars: [
        { title: L("Learn", "Սովորել"), desc: L("Self-paced and cohort courses with an AI tutor in every lesson.", "Ինքնուրույն և խմբային դասընթացներ՝ AI ուսուցչով յուրաքանչյուր դասում։") },
        { title: L("Assess", "Գնահատել"), desc: L("Quizzes, rubric-based assignments and professional teacher assessment.", "Թեստեր, չափանիշներով գնահատվող առաջադրանքներ և ուսուցիչների մասնագիտական ատեստավորում։") },
        { title: L("Certify", "Հավաստագրել"), desc: L("Earn certificates that show what you can do.", "Վաստակեք հավաստագրեր, որոնք ցույց են տալիս ձեր կարողությունները։") },
        { title: L("Grow", "Աճել"), desc: L("Track your progress and get feedback from experienced educators.", "Հետևեք ձեր առաջընթացին և ստացեք արձագանք փորձառու մանկավարժներից։") },
      ],
    },
  },
  {
    id: "home-features",
    type: "features",
    visible: true,
    data: {
      title: L("Everything you need to grow", "Այն ամենը, ինչ պետք է աճելու համար"),
      subtitle: L("A learning experience designed by educators, powered by AI.", "Ուսուցման փորձ՝ ստեղծված մանկավարժների կողմից, AI-ի աջակցությամբ։"),
      bgColor: "#FFFFFF",
      cards: [
        { icon: "AI", color: "#7000E3", title: L("An AI tutor in every lesson", "AI ուսուցիչ յուրաքանչյուր դասում"), desc: L("Ask anything, anytime. Your tutor explains, quizzes and coaches you through every concept.", "Հարցրեք ցանկացած բան, ցանկացած պահի։ Ձեր ուսուցիչը բացատրում է, ստուգում և ուղեկցում յուրաքանչյուր թեմայում։") },
        { icon: "✓", color: "#EF5F10", title: L("Real feedback on your work", "Իրական արձագանք ձեր աշխատանքին"), desc: L("Submit assignments and get rubric-based feedback, reviewed by experts.", "Հանձնեք առաջադրանքներ և ստացեք չափանիշների վրա հիմնված, փորձագետների կողմից ստուգված արձագանք։") },
        { icon: "★", color: "#7000E3", title: L("Certificates", "Հավաստագրեր"), desc: L("Finish a course and earn a certificate you can share.", "Ավարտեք դասընթացը և ստացեք հավաստագիր, որով կարող եք կիսվել։") },
        { icon: "↗", color: "#EF5F10", title: L("Track your progress", "Հետևեք ձեր առաջընթացին"), desc: L("See exactly where you are across lessons, quizzes and assignments.", "Տեսեք ձեր առաջընթացը դասերում, թեստերում և առաջադրանքներում։") },
        { icon: "◎", color: "#7000E3", title: L("Learn anywhere", "Սովորեք ամենուր"), desc: L("Phone, tablet or laptop — your progress follows you.", "Հեռախոս, պլանշետ թե համակարգիչ՝ ձեր առաջընթացը միշտ ձեզ հետ է։") },
        { icon: "◆", color: "#EF5F10", title: L("Built in Armenia", "Ստեղծված Հայաստանում"), desc: L("Grounded in 10+ years of work in Armenian classrooms — in Armenian and English.", "Հիմնված Հայաստանի դպրոցներում 10+ տարվա աշխատանքի վրա՝ հայերեն և անգլերեն։") },
      ],
    },
  },
  {
    id: "home-educators",
    type: "people",
    visible: true,
    anchor: "educators",
    data: {
      title: L("Our educators", "Մեր մանկավարժները"),
      subtitle: L(
        "Learn from experienced educators who have transformed classrooms across Armenia.",
        "Սովորեք փորձառու մանկավարժներից, ովքեր փոխակերպել են դասարաններ ամբողջ Հայաստանում։",
      ),
      bgColor: "#F2F2F2",
      // Photos and exact titles: Admin → Website → Home → Our educators.
      people: AEI_EDUCATORS,
    },
  },
  {
    id: "home-stats",
    type: "stats",
    visible: true,
    anchor: "aei",
    data: {
      title: L("AEI at a glance", "AEI-ն մեկ հայացքով"),
      desc: L(
        "Armenia Education Initiative (formerly Teach For Armenia) has spent more than a decade bringing great educators to Armenia's classrooms, especially in the regions. Dasavandir.org brings that experience online.",
        "Հայաստանի կրթական նախաձեռնությունը (նախկինում՝ «Դասավանդի՛ր, Հայաստան») ավելի քան տասը տարի լավագույն մանկավարժներին բերում է Հայաստանի դասարաններ, հատկապես՝ մարզերում։ Dasavandir.org-ը այդ փորձը տեղափոխում է առցանց։",
      ),
      button: { label: L("Visit AEI website ↗", "Այցելել AEI կայք ↗"), action: "link", href: "https://www.armeniaeducationinitiative.org/en" },
      bgColor: "#7000E3",
      items: [
        { number: L("60,000+", "60,000+"), label: L("Students reached every year", "աշակերտ՝ ամեն տարի") },
        { number: L("550+", "550+"), label: L("Alumni transforming classrooms", "շրջանավարտ, որոնք փոխում են դասարանները") },
        { number: L("20%", "20%"), label: L("Of Armenia's regional schools partnered", "Հայաստանի մարզային դպրոցների՝ գործընկեր") },
        { number: L("10+", "10+"), label: L("Years of impact", "տարվա ազդեցություն") },
      ],
    },
  },
  {
    id: "home-courses",
    type: "courses",
    visible: true,
    anchor: "courses",
    data: {
      title: L("Featured courses", "Առաջարկվող դասընթացներ"),
      subtitle: L(
        "Hand-picked programs to grow your skills. Start today, learn at your own pace.",
        "Ընտրված ծրագրեր՝ ձեր հմտությունները զարգացնելու համար։ Սկսեք այսօր, սովորեք ձեր տեմպով։",
      ),
      courseIds: [],
      limit: 6,
      cardCta: L("View course", "Դիտել դասընթացը"),
      viewAll: { label: L("All courses →", "Բոլոր դասընթացները →"), action: "link", href: "/courses" },
      bgColor: "#F2F2F2",
    },
  },
  {
    id: "home-steps",
    type: "steps",
    visible: true,
    data: {
      title: L("How it works", "Ինչպես է աշխատում"),
      subtitle: L("From first click to certificate in three steps.", "Առաջին քայլից մինչև հավաստագիր՝ երեք քայլով։"),
      bgColor: "#272626",
      items: [
        {
          title: L("Choose your course", "Ընտրեք դասընթացը"),
          desc: L("Browse the catalog and preview every module before you commit.", "Ծանոթացեք կատալոգին և դիտեք յուրաքանչյուր մոդուլ՝ նախքան որոշում կայացնելը։"),
        },
        {
          title: L("Create your account", "Ստեղծեք հաշիվ"),
          desc: L("Sign up in seconds with email or Google and secure your seat.", "Գրանցվեք վայրկյանների ընթացքում՝ էլ. փոստով կամ Google-ով, և ամրագրեք ձեր տեղը։"),
        },
        {
          title: L("Learn & get certified", "Սովորեք և ստացեք հավաստագիր"),
          desc: L("Learn with your AI tutor, submit assignments, get feedback and earn your certificate.", "Սովորեք AI ուսուցչի հետ, հանձնեք առաջադրանքներ, ստացեք արձագանք և վաստակեք ձեր հավաստագիրը։"),
        },
      ],
    },
  },
  {
    id: "home-cta",
    type: "cta",
    visible: true,
    data: {
      title: L("Your next chapter starts here.", "Ձեր հաջորդ գլուխը սկսվում է այստեղ։"),
      desc: L(
        "Join educators and learners across Armenia who are growing with Dasavandir.",
        "Միացեք Հայաստանի մանկավարժներին և սովորողներին, ովքեր աճում են Dasavandir-ի հետ։",
      ),
      button: { label: L("Get started free →", "Սկսել անվճար →"), action: "signup", href: "" },
      bgColor: "#7000E3",
    },
  },
];

export type MenuLocation = "nav" | "footer";

export interface MenuItem {
  id: string;
  location: MenuLocation;
  label: { en: string; hy: string };
  href: string;
  visible: boolean;
}

/** Default nav + footer links (the auth buttons + language toggle are fixed chrome, not menu items). */
export const DEFAULT_MENU: MenuItem[] = [
  { id: "nav-about", location: "nav", label: { en: "About", hy: "Մեր մասին" }, href: "/#about", visible: true },
  { id: "nav-educators", location: "nav", label: { en: "Our educators", hy: "Մեր մանկավարժները" }, href: "/#educators", visible: true },
  { id: "nav-aei", location: "nav", label: { en: "AEI at a glance", hy: "AEI-ն մեկ հայացքով" }, href: "/#aei", visible: true },
  { id: "nav-courses", location: "nav", label: { en: "Courses", hy: "Դասընթացներ" }, href: "/#courses", visible: true },
  { id: "footer-terms", location: "footer", label: { en: "Terms of Service", hy: "Օգտագործման Պայմաններին" }, href: "/terms", visible: true },
  { id: "footer-privacy", location: "footer", label: { en: "Privacy Policy", hy: "Գաղտնիության Քաղաքականությանը" }, href: "/privacy", visible: true },
];
