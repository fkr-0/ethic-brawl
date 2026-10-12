import type { CharacterId } from '@/content/characters/character-data';
import type { ReleaseRosterId } from '@/content/characters/release-roster';
import type { StageHazardId, StoryStageId } from './story-stage-data';

export interface StoryDialogueLine {
  speaker: string;
  text: string;
}

export interface StoryEncounterNarrative {
  wave: number;
  opponent: CharacterId;
  conflict: string;
  preFight: readonly StoryDialogueLine[];
  combatCommentary: readonly string[];
  postFightVerdict: string;
  callback: string;
}

export interface StoryArenaTileDefinition {
  id: string;
  label: string;
  visual: string;
  gameplayRead: string;
}

export interface StoryHazardDilemma {
  hazard: StageHazardId;
  question: string;
  behavior: string;
  crowdConsequence: string;
}

export interface StoryStageDepth {
  philosophicalTheme: string;
  coreQuestion: string;
  recurringMotif: string;
  arenaTiles: readonly StoryArenaTileDefinition[];
  hazardDilemmas: readonly StoryHazardDilemma[];
  encounters: readonly StoryEncounterNarrative[];
  interStageCallbacks: readonly string[];
}

/**
 * Conviction-meter copy for every selectable release philosopher. These are
 * doctrine cues, not alignment scores: the meter describes what a fighter
 * believes they are defending as pressure rises.
 */
export const PHILOSOPHER_CONVICTION_FLAVOR: Readonly<Record<ReleaseRosterId, string>> = {
  camus: 'ABSURD REVOLT // refuse false consolation; defend shared human limits anyway',
  machiavelli: 'VIRTÙ / FORTUNA // read power as it moves, then act before fortune closes the lane',
  diogenes:
    'AUTARKEIA // need less, speak freely, and make convention explain itself to the barrel',
  leibniz:
    'SUFFICIENT REASON // demand an account of why this world, this rule, this blow had to be',
  foucault:
    'POWER / KNOWLEDGE // locate the discipline producing truth, then make resistance visible',
  deleuze_guattari:
    'RHIZOME // route desire around the hierarchy; become a connection it cannot index',
  marx: 'PRAXIS // expose the material relation beneath the slogan and change it through collective action',
  bakunin:
    'ANTI-AUTHORITY // freedom is social or it is a badge; break command before command owns the crowd',
  schmitt:
    'SOVEREIGN DECISION // watch who names the emergency and therefore decides the political boundary',
  socrates: 'EXAMINED LIFE // keep asking what the victory means until certainty drops its guard',
  kant: 'AUTONOMY // act on a maxim you could will as law, not merely on the command flashing overhead',
  kierkegaard:
    'SUBJECTIVE COMMITMENT // anxiety proves the choice is yours; no system can make the leap for you',
  stirner:
    'OWNNESS // treat every sacred abstraction as a claim on the unique one, then decide what is actually yours',
};

export function getConvictionFlavor(characterId: CharacterId): string {
  return (
    PHILOSOPHER_CONVICTION_FLAVOR[characterId as ReleaseRosterId] ??
    'CONVICTION // no doctrine profile is authored for this legacy combatant'
  );
}

export const STORY_STAGE_DEPTH: Readonly<Record<StoryStageId, StoryStageDepth>> = {
  babylon: {
    philosophicalTheme: 'Law, civic myth, and the examined legitimacy of order',
    coreQuestion: 'When law becomes spectacle, is obedience still a civic virtue?',
    recurringMotif: 'THE TABLET REMEMBERS',
    arenaTiles: [
      {
        id: 'babylon-wet-processional-stone',
        label: 'Processional Stone',
        visual: 'Rain-dark basalt with cyan cuneiform reflections and bronze drainage seams.',
        gameplayRead: 'Broad calm lane that keeps the opening encounter readable.',
      },
      {
        id: 'babylon-archive-bronze',
        label: 'Archive Bronze',
        visual:
          'Stamped civic tablets, chain tracks, and magenta index-light leaking through cracks.',
        gameplayRead:
          'Dense archival texture marks the middle encounter without changing collision.',
      },
      {
        id: 'babylon-ziggurat-step',
        label: 'Ziggurat Step',
        visual: 'Heat-split stair slabs, brazier soot, and failing legal glyphs.',
        gameplayRead: 'Hard diagonal seams point toward the final gatekeeper.',
      },
    ],
    hazardDilemmas: [
      {
        hazard: 'falling_brick',
        question: 'Preserve the monument or preserve the people beneath it?',
        behavior:
          'The collapsing civic facade turns inherited law into immediate spatial pressure.',
        crowdConsequence:
          'Protecting bystanders strengthens anti-boss trust; careless evasion reads as another elite exemption.',
      },
      {
        hazard: 'neon_short',
        question: 'When public signs lie, is destroying them clarification or censorship?',
        behavior: 'Failing propaganda panels telegraph dangerous arcs across the market.',
        crowdConsequence:
          'The crowd distinguishes deliberate iconoclasm from collateral destruction.',
      },
    ],
    encounters: [
      {
        wave: 1,
        opponent: 'socrates',
        conflict: 'Examination versus inherited civic certainty',
        preFight: [
          {
            speaker: 'SOCRATES',
            text: 'Before we fight: what exactly does this city think it is teaching us?',
          },
          { speaker: 'ARCHIVE', text: 'QUESTION DETECTED. PLEASE CONVERT QUESTION INTO PURCHASE.' },
        ],
        combatCommentary: [
          'A good block is not yet a good reason.',
          'The market applauds whichever premise survives contact.',
        ],
        postFightVerdict:
          'The first tablet cracks: a law unable to answer questions has mistaken silence for consent.',
        callback:
          'The phrase “what does the city think it is teaching?” returns whenever a later system calls coercion neutral.',
      },
      {
        wave: 2,
        opponent: 'schmitt',
        conflict: 'Sovereign exception versus rule-bound legitimacy',
        preFight: [
          {
            speaker: 'SCHMITT',
            text: 'The emergency is the moment when the decorative rules stop pretending to govern.',
          },
          { speaker: 'CROWD', text: 'Funny. The emergency alarm has a corporate sponsor.' },
        ],
        combatCommentary: [
          'Who decides the exception when every siren is monetized?',
          'The archive closes lanes and calls the closure order.',
        ],
        postFightVerdict:
          'The archive records that emergency power is still power, even when the siren has excellent typography.',
        callback:
          'Later checkpoints repeat the emergency language with cleaner marble and worse intentions.',
      },
      {
        wave: 3,
        opponent: 'machiavelli',
        conflict: 'Political necessity versus the ethics of means',
        preFight: [
          {
            speaker: 'MACHIAVELLI',
            text: 'A city is not saved by appearing innocent. It is saved by understanding consequences.',
          },
          { speaker: 'GATE', text: 'CONSEQUENCE PACKAGE AVAILABLE IN PREMIUM.' },
        ],
        combatCommentary: [
          'Fortune has a health bar now.',
          'The gatekeeper calls every tactic necessary until the gate changes owners.',
        ],
        postFightVerdict:
          'Babylon falls without proving purity: prudence remains useful, but necessity loses its unlimited expense account.',
        callback: 'Every later route asks who pays when “necessity” becomes the default excuse.',
      },
    ],
    interStageCallbacks: [
      'THE TABLET REMEMBERS becomes graffiti in the ruins.',
      'Babylon’s sponsored emergency siren returns as Arcology lockdown policy.',
    ],
  },
  babylon_postapocalypse: {
    philosophicalTheme: 'Scarcity, solidarity, and the refusal to turn survival into moral worth',
    coreQuestion: 'Does catastrophe justify ranking whose life deserves resources?',
    recurringMotif: 'THE TABLET REMEMBERS, EVEN UNDER SAND',
    arenaTiles: [
      {
        id: 'ruin-sandstone-circuit',
        label: 'Circuit Ruin',
        visual:
          'Cracked temple sandstone threaded with exposed fiber-optic roots and dead blue LEDs.',
        gameplayRead: 'Large broken slabs keep silhouettes readable through dust.',
      },
      {
        id: 'overgrown-server-mosaic',
        label: 'Server Mosaic',
        visual:
          'Moss, cable vines, solar-film scraps, and cuneiform chips grown together like a bad theology.',
        gameplayRead: 'Green growth bands mark lateral safe lanes during storm pulses.',
      },
      {
        id: 'dust-buried-processional',
        label: 'Buried Processional',
        visual: 'Half-visible bronze inlays under windblown ochre sand and scavenger footprints.',
        gameplayRead: 'Wind streaks indicate the approaching hazard direction.',
      },
    ],
    hazardDilemmas: [
      {
        hazard: 'scarcity_triage_gate',
        question: 'Spend scarce shelter charge on yourself or keep the public filter alive?',
        behavior:
          'A telegraphed refuge window offers personal safety while the crowd-side filter loses power.',
        crowdConsequence:
          'Self-preservation raises crowd suspicion; absorbing risk for the shared filter lowers anti-player hostility.',
      },
      {
        hazard: 'riot_surge',
        question: 'Can panic be treated as guilt?',
        behavior:
          'Survivor movement compresses the available lane without declaring the crowd an enemy.',
        crowdConsequence:
          'Protective spacing reads as solidarity; striking through the surge validates the bunker’s selection doctrine.',
      },
    ],
    encounters: [
      {
        wave: 1,
        opponent: 'diogenes',
        conflict: 'Voluntary simplicity versus scarcity imposed by power',
        preFight: [
          {
            speaker: 'DIOGENES',
            text: 'Owning little is freedom only when the bunker is not stealing the rest.',
          },
          { speaker: 'BUNKER AI', text: 'MINIMALISM DETECTED. SUBSCRIPTION DOWNGRADED.' },
        ],
        combatCommentary: [
          'A barrel chosen is not a ration denied.',
          'Dust makes luxury and necessity easier to tell apart.',
        ],
        postFightVerdict:
          'Ascetic freedom survives; engineered deprivation does not get to borrow its virtue.',
        callback: 'The old market’s poverty becomes a weaponized scarcity metric.',
      },
      {
        wave: 2,
        opponent: 'bakunin',
        conflict: 'Mutual aid versus command justified by emergency',
        preFight: [
          {
            speaker: 'BAKUNIN',
            text: 'If survival requires a master, the master will make survival permanently scarce.',
          },
          { speaker: 'SCARCITY ARBITER', text: 'COOPERATION EXCEEDS AUTHORIZED BANDWIDTH.' },
        ],
        combatCommentary: [
          'The aid line moves faster after nobody salutes.',
          'The arbiter calls solidarity an exploit.',
        ],
        postFightVerdict:
          'The survivors discover that coordination need not become command merely because the roof is on fire.',
        callback: 'The phrase “authorized bandwidth” becomes hacker slang in the Sprawl.',
      },
      {
        wave: 3,
        opponent: 'camus',
        conflict: 'Absurd endurance versus nihilistic survival arithmetic',
        preFight: [
          {
            speaker: 'CAMUS',
            text: 'The world offers no guarantee. That is not permission to make other people disposable.',
          },
          {
            speaker: 'DUST RADIO',
            text: 'WEATHER UPDATE: MEANINGLESS, WITH A CHANCE OF MUTUAL AID.',
          },
        ],
        combatCommentary: [
          'Revolt is a limit placed on what survival may demand.',
          'The storm has no opinion; the bunker does.',
        ],
        postFightVerdict:
          'Meaning remains unavailable, but solidarity is still a choice—and the bunker loses its monopoly on necessity.',
        callback:
          '“The storm has no opinion” returns when the labs blame causal systems for policy choices.',
      },
    ],
    interStageCallbacks: [
      'Babylon’s bronze law survives as scrap, proving institutions can outlive their reasons.',
      'Mutual-aid radio becomes the first pirate relay heard in the Sprawl.',
    ],
  },
  sprawl: {
    philosophicalTheme: 'Alienation, ownness, and resistance inside commodified urban life',
    coreQuestion:
      'Who owns a self when every desire, street, and social relation has a meter attached?',
    recurringMotif: 'NO PUBLIC SQUARE // MAKE ONE',
    arenaTiles: [
      {
        id: 'rain-market-grid',
        label: 'Rain Market Grid',
        visual:
          'Oil-slick asphalt, magenta vendor tape, puddled kanji/cuneiform mashups, and hacked price arrows.',
        gameplayRead: 'Bright stall lines form clean lane boundaries in heavy rain.',
      },
      {
        id: 'hacker-den-cablemat',
        label: 'Cablemat',
        visual:
          'Braided power leads, heat vents, stickered access plates, and jury-rigged cooling grilles.',
        gameplayRead: 'Cable bundles telegraph the dangerous side of electrical events.',
      },
      {
        id: 'tenement-service-concrete',
        label: 'Service Concrete',
        visual:
          'Patched concrete, delivery QR ghosts, drain channels, and anti-rent stencil layers.',
        gameplayRead: 'Drain channels make rush vectors readable under crowd pressure.',
      },
    ],
    hazardDilemmas: [
      {
        hazard: 'trolley_switchyard',
        question:
          'Dodge the incoming maintenance car and redirect it toward spectators, or take the harder lane yourself?',
        behavior:
          'A visible switch flips when a fighter crosses the escape plate, transferring the hazard to the crowd-side rail.',
        crowdConsequence:
          'Redirecting danger toward spectators spikes anti-player sentiment; holding the exposed lane earns solidarity.',
      },
      {
        hazard: 'neon_short',
        question: 'Is sabotage emancipatory when the same grid keeps the clinic powered?',
        behavior: 'Market signs and public-service cables share the same overloaded circuit.',
        crowdConsequence:
          'Repeated indiscriminate destruction makes anti-corporate anger turn against the fighter.',
      },
    ],
    encounters: [
      {
        wave: 1,
        opponent: 'stirner',
        conflict: 'Ownness versus identities sold back as sacred brands',
        preFight: [
          {
            speaker: 'STIRNER',
            text: 'Your profile says you are 73 percent authentic. Congratulations on becoming a coupon.',
          },
          { speaker: 'AD KIOSK', text: 'REBELLION PLUS™ FREE FOR SEVEN DAYS.' },
        ],
        combatCommentary: [
          'Every sacred brand wants rent from the unique one.',
          'The market can sell anti-market merch faster than you can punch it.',
        ],
        postFightVerdict:
          'The self slips the product category, though the kiosk immediately launches a “post-category” campaign.',
        callback: 'The bunker’s “authorized bandwidth” is now printed on pirate routers as a joke.',
      },
      {
        wave: 2,
        opponent: 'marx',
        conflict: 'Commodity spectacle versus material relations and alienated labor',
        preFight: [
          {
            speaker: 'MARX',
            text: 'The billboard calls this freedom because it has hidden the shift schedule behind the logo.',
          },
          { speaker: 'MARKET', text: 'LABOR RELATIONSHIP NOT FOUND. TRY PREMIUM ANALYTICS.' },
        ],
        combatCommentary: [
          'The commodity gets a hologram; the courier gets rain.',
          'A crowd becomes political when it recognizes the same invoice.',
        ],
        postFightVerdict: 'The neon keeps glowing, but its prices stop passing for natural law.',
        callback:
          'The Sprawl learns to ask who owns the infrastructure before accepting its morality.',
      },
      {
        wave: 3,
        opponent: 'foucault',
        conflict: 'Diffuse discipline versus visible resistance',
        preFight: [
          {
            speaker: 'FOUCAULT',
            text: 'Do not search for one villainous camera. Ask why the street has learned to police itself.',
          },
          { speaker: 'CAMERA 9', text: 'SELF-POLICING SCORE: NEEDS IMPROVEMENT.' },
        ],
        combatCommentary: [
          'Power is busiest where nobody has to issue an order.',
          'A hacked lens does not abolish the habit of surveillance.',
        ],
        postFightVerdict:
          'The cameras go dark; the harder victory is noticing which commands remain inside the crowd.',
        callback:
          'The Arcology entrance turns diffuse discipline into marble, badges, and cheerful consent screens.',
      },
    ],
    interStageCallbacks: [
      'The mutual-aid radio becomes a mesh network under the market.',
      '“Who owns the infrastructure?” is spray-painted across the Arcology checkpoint.',
    ],
  },
  arcology_entrance: {
    philosophicalTheme: 'Autonomy, sovereignty, and the manufacture of legitimate obedience',
    coreQuestion:
      'Is a rule legitimate because it is universal, because a sovereign enforces it, or because people can author it themselves?',
    recurringMotif: 'CONSENT REQUIRED // EXIT DISABLED',
    arenaTiles: [
      {
        id: 'corporate-marble-checkpoint',
        label: 'Compliance Marble',
        visual:
          'White stone with gold access rails, biometric seams, and immaculate impact-resistant grout.',
        gameplayRead: 'High-contrast gate lines make checkpoint zones unmistakable.',
      },
      {
        id: 'propaganda-glass',
        label: 'Virtue Glass',
        visual: 'Transparent floor panels scrolling employee virtues over armed security conduits.',
        gameplayRead: 'Scrolling copy marks hazard timing without moving collision geometry.',
      },
      {
        id: 'turnstile-carbon',
        label: 'Turnstile Carbon',
        visual: 'Dark carbon inserts, scanner halos, queue arrows, and confiscation bins.',
        gameplayRead: 'Queue arrows exaggerate lane funnels around security pressure.',
      },
    ],
    hazardDilemmas: [
      {
        hazard: 'prisoners_dilemma_checkpoint',
        question:
          'Cooperate with the opponent to disable mutual punishment, or defect for a short personal opening?',
        behavior:
          'A paired checkpoint charges both sides until one occupies the cooperation plate; defecting grants position but prolongs shared damage pressure.',
        crowdConsequence:
          'Reciprocal cooperation lowers volatility; repeated opportunistic defection makes spectators demand harsher authority.',
      },
      {
        hazard: 'drone_crossfire',
        question: 'Does security remain neutral when only one class controls the targeting list?',
        behavior:
          'Corporate drones advertise procedural neutrality while enforcing asymmetric firing lanes.',
        crowdConsequence:
          'Destroying security machinery raises anti-boss demand; using civilians as cover reverses it.',
      },
    ],
    encounters: [
      {
        wave: 1,
        opponent: 'kant',
        conflict: 'Autonomous duty versus heteronomous compliance',
        preFight: [
          {
            speaker: 'KANT',
            text: 'A command is not moral merely because the turnstile says it applies to everyone.',
          },
          { speaker: 'TURNSTILE', text: 'UNIVERSAL ACCESS POLICY: EXECUTIVES MAY SKIP.' },
        ],
        combatCommentary: [
          'Universal law with a VIP exception is just branding.',
          'Autonomy begins where the scanner cannot supply the reason.',
        ],
        postFightVerdict:
          'The gate learns the difference between universality and uniform enforcement badly, then invoices everyone for the lesson.',
        callback: 'Babylon’s bronze law returns as polished compliance language.',
      },
      {
        wave: 2,
        opponent: 'schmitt',
        conflict: 'Sovereign exception versus constitutional procedure',
        preFight: [
          {
            speaker: 'SCHMITT',
            text: 'Your procedure survives only until someone must decide what counts as an emergency.',
          },
          { speaker: 'LOBBY PA', text: 'EMERGENCY STATUS IS NOW A RECURRING SUBSCRIPTION.' },
        ],
        combatCommentary: [
          'The exception has a concierge desk.',
          'A checkpoint reveals who may cross when the normal rule is suspended.',
        ],
        postFightVerdict:
          'The sovereign decision becomes visible—and therefore contestable—when the emergency stops pretending to be weather.',
        callback: 'The sponsored siren from Babylon finally admits who presses the button.',
      },
      {
        wave: 3,
        opponent: 'machiavelli',
        conflict: 'Effective political action versus legitimacy and public trust',
        preFight: [
          {
            speaker: 'MACHIAVELLI',
            text: 'If you want the elevator, understand the guards, the crowd, and what each fears losing.',
          },
          { speaker: 'RECEPTION', text: 'FEAR HAS BEEN MOVED TO FLOOR 47.' },
        ],
        combatCommentary: [
          'Political intelligence is not the same thing as moral permission.',
          'The lobby changes sides faster than its mission statement.',
        ],
        postFightVerdict:
          'Strategy opens the elevator, but the crowd keeps the receipt for every means used to get there.',
        callback: 'Babylon’s question—who pays for necessity?—boards the elevator too.',
      },
    ],
    interStageCallbacks: [
      'Sprawl graffiti appears beneath the polished propaganda glass after every blackout.',
      'The entrance turns “neutral procedure” into the labs’ claim of “neutral causation.”',
    ],
  },
  arcology_labs: {
    philosophicalTheme:
      'Determinism, responsibility, subjectivity, and the politics hidden inside technical systems',
    coreQuestion:
      'If behavior can be predicted or conditioned, who remains responsible for the system that does the conditioning?',
    recurringMotif: 'THE PROTOCOL IS NOT WEATHER',
    arenaTiles: [
      {
        id: 'sterile-resin-grid',
        label: 'Sterile Grid',
        visual: 'Seamless pale resin, blue maintenance coordinates, and red decontamination rails.',
        gameplayRead:
          'Clinical grid lines make fixed-pattern hazards easy to learn and hard to excuse.',
      },
      {
        id: 'containment-glass-run',
        label: 'Containment Run',
        visual:
          'Frosted cell glass, observation numbering, embedded restraint anchors, and condensation.',
        gameplayRead: 'Cell numbers provide deterministic spatial reference points.',
      },
      {
        id: 'hologram-diagnostic-floor',
        label: 'Diagnostic Floor',
        visual:
          'Projected causal trees, probability traces, and clinical labels drifting over mirrored steel.',
        gameplayRead: 'Projected paths preview the deterministic drone pattern before it executes.',
      },
    ],
    hazardDilemmas: [
      {
        hazard: 'determinist_conveyor',
        question:
          'If the path is perfectly predictable, does choosing to stay on it stop being a choice?',
        behavior:
          'A fixed repeating lane sequence is published in advance; fighters may follow it safely or break pattern at positional cost.',
        crowdConsequence:
          'The lab calls all outcomes inevitable; survivors react strongly when a fighter demonstrates an avoidable alternative.',
      },
      {
        hazard: 'lab_decontamination_burst',
        question: 'When safety protocol harms captives by design, is following protocol an excuse?',
        behavior:
          'Sterilization bursts protect equipment while pressuring occupied containment lanes.',
        crowdConsequence:
          'Shielding escapees raises solidarity; exploiting the burst against them validates lab authority.',
      },
    ],
    encounters: [
      {
        wave: 1,
        opponent: 'leibniz',
        conflict: 'Sufficient reason and ordered explanation versus technocratic fatalism',
        preFight: [
          {
            speaker: 'LEIBNIZ',
            text: 'A sufficient reason is not the same thing as a sufficient excuse.',
          },
          { speaker: 'LAB CORE', text: 'EXCUSE GENERATED WITH 99.7% CONFIDENCE.' },
        ],
        combatCommentary: [
          'Explanation can expose responsibility instead of erasing it.',
          'The causal graph has a funding source.',
        ],
        postFightVerdict:
          'The lab keeps its causes but loses the trick of presenting policy as metaphysical necessity.',
        callback: '“The storm has no opinion” becomes “the causal graph has a funding source.”',
      },
      {
        wave: 2,
        opponent: 'kierkegaard',
        conflict: 'Subjective commitment and anxiety versus outsourced choice',
        preFight: [
          {
            speaker: 'KIERKEGAARD',
            text: 'The machine can predict my anxiety. It still cannot make my commitment for me.',
          },
          { speaker: 'PREDICTOR', text: 'COMMITMENT EVENT: STATISTICALLY INCONVENIENT.' },
        ],
        combatCommentary: [
          'Prediction is not participation.',
          'Anxiety survives the dashboard because the choice remains first-person.',
        ],
        postFightVerdict: 'The predictor forecasts the leap and still cannot perform it.',
        callback:
          'The Arcology consent screen returns as a lab checkbox labelled “voluntary outcome.”',
      },
      {
        wave: 3,
        opponent: 'deleuze_guattari',
        conflict: 'Assemblages and desiring-production versus centralized behavioral control',
        preFight: [
          {
            speaker: 'DELEUZE & GUATTARI',
            text: 'The lab wants a tree because roots are easier to own. Unfortunately, the vents have become a rhizome.',
          },
          { speaker: 'LAB CORE', text: 'UNAUTHORIZED HORIZONTALITY DETECTED.' },
        ],
        combatCommentary: [
          'A containment map becomes obsolete when every edge starts connecting.',
          'Control hates a route it did not authorize.',
        ],
        postFightVerdict:
          'The protocol loses the monopoly on connection; the escape network has no executive node to arrest.',
        callback: 'Sprawl mesh radio reappears inside the lab as an escape topology.',
      },
    ],
    interStageCallbacks: [
      '“The protocol is not weather” rejects both the dust bunker’s fatalism and the lobby’s neutral-procedure myth.',
      'The labs’ causal maps become decorative art in the penthouse, stripped of the suffering that produced them.',
    ],
  },
  arcology_penthouse: {
    philosophicalTheme:
      'Sovereignty, ownership, political means, and whether liberation can reproduce the throne it defeats',
    coreQuestion:
      'After taking the tower, what stops the victor from becoming the next doctrine engine?',
    recurringMotif: 'NO GODS ABOVE RENT',
    arenaTiles: [
      {
        id: 'obsidian-skyglass',
        label: 'Skyglass',
        visual:
          'Smoked glass over cloud depth, gold structural ribs, and a city-sized reflection underfoot.',
        gameplayRead:
          'Dark panels with bright ribs preserve fighter silhouettes against the panoramic skyline.',
      },
      {
        id: 'executive-garden-stone',
        label: 'Executive Garden',
        visual:
          'Imported pale stone, impossible moss, irrigation LEDs, and discreet anti-riot anchor points.',
        gameplayRead: 'Garden borders clearly mark luxury cover zones without adding collision.',
      },
      {
        id: 'server-altar-gold',
        label: 'Doctrine Altar',
        visual:
          'Gold server grilles, black cooling glass, shareholder seals, and storm-lit holographic voting rings.',
        gameplayRead: 'Concentric rings focus attention on the final confrontation lane.',
      },
    ],
    hazardDilemmas: [
      {
        hazard: 'veil_of_ignorance_floor',
        question:
          'Choose a rule before the floor reveals whether you or the crowd will bear its cost.',
        behavior:
          'A hidden allocation resolves only after the commitment window, forcing decisions without knowing who benefits.',
        crowdConsequence:
          'Rules chosen only when personally advantageous are remembered by the city broadcast; symmetric choices stabilize trust.',
      },
      {
        hazard: 'penthouse_laser_grid',
        question: 'Is control legitimate because it is precise?',
        behavior: 'Executive lasers draw immaculate exclusion zones across a visibly unequal room.',
        crowdConsequence:
          'Precision without consent intensifies anti-boss sentiment; redirecting it toward spectators transfers blame to the fighter.',
      },
    ],
    encounters: [
      {
        wave: 1,
        opponent: 'machiavelli',
        conflict: 'Seizing effective power versus reproducing the regime’s methods',
        preFight: [
          {
            speaker: 'MACHIAVELLI',
            text: 'You have reached the place where principles discover whether they can govern consequences.',
          },
          { speaker: 'BOARD TABLE', text: 'PRINCIPLES MAY BE VALIDATED WITH EXECUTIVE PARKING.' },
        ],
        combatCommentary: [
          'Taking the room is not yet deciding what the room should be for.',
          'Every shortcut now has a panoramic view.',
        ],
        postFightVerdict:
          'Power literacy survives the ascent; the throne’s claim that effectiveness settles legitimacy does not.',
        callback: 'The gatekeeper’s “necessity” returns as the victor’s temptation.',
      },
      {
        wave: 2,
        opponent: 'marx',
        conflict:
          'Private ownership of the city versus collective control of its material infrastructure',
        preFight: [
          {
            speaker: 'MARX',
            text: 'The penthouse calls itself an idea because “ownership deed with armed HVAC” sounds vulgar.',
          },
          { speaker: 'BUILDING', text: 'COMMON OWNERSHIP FEATURE NOT ENABLED.' },
        ],
        combatCommentary: [
          'The skyline is beautiful; the title registry is doing the violence.',
          'A revolution that changes the logo but not the relation has changed the weather skin.',
        ],
        postFightVerdict:
          'The city below enters the argument as an owner-shaped absence that can no longer be hidden by altitude.',
        callback: 'The Sprawl’s invoice reaches the penthouse with interest.',
      },
      {
        wave: 3,
        opponent: 'schmitt',
        conflict:
          'Final sovereign decision versus institutions that can survive disagreement without a permanent exception',
        preFight: [
          {
            speaker: 'SCHMITT',
            text: 'At the end, someone decides. Your only question is whether you admit it.',
          },
          {
            speaker: 'CITY MESH',
            text: 'COUNTERPROPOSAL: MANY PEOPLE DECIDE, SLOWLY, WITH TERRIBLE AUDIO.',
          },
        ],
        combatCommentary: [
          'The final boss is the fantasy that finality makes authority rightful.',
          'The city refuses to become one voice merely because the tower has one microphone.',
        ],
        postFightVerdict:
          'The throne is defeated without proving politics finished: the city keeps disagreement, distributes the microphone, and disables premium sovereignty.',
        callback: 'The campaign ends where Babylon began—with a question instead of a command.',
      },
    ],
    interStageCallbacks: [
      'Every prior slogan appears on the city mesh as evidence, not scripture.',
      'THE TABLET REMEMBERS becomes “THE CITY REMEMBERS,” closing the civic-memory motif without granting a final doctrine.',
    ],
  },
};
