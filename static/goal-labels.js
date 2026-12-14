/* Local suggestions for a goal title. No account data, requests, or time accounting.
   Phrases are literal words. Add inflections and domain-specific expressions here. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MetronGoalLabels = api;
})(typeof globalThis === 'undefined' ? this : globalThis, function () {
  'use strict';

  // Match Greek tonos, diaeresis, both sigma forms and decomposed accents alike.
  // Keep the spelling of words as entered for the visible explanation.
  const key = value => value.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').replace(/ς/g, 'σ');
  const words = text => [...text.matchAll(/[cC](?:\+\+|#)(?![\p{L}\p{N}])|[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu)]
    .map(m => ({ raw: m[0], key: key(m[0]), start: m.index, end: m.index + m[0].length }));
  const index = new Map(), phrases = new Set();
  const stats = { total: 0, deep: 0, shallow: 0, english: 0, greek: 0, mixed: 0, byDomain: {} };
  const GENERIC = 1, TOPIC = 2, TASK = 3;
  function add(label, domain, rank, entries) {
    for (const phrase of entries.split(/[|\n]/)) {
      const parts = words(phrase).map(word => word.key);
      if (!parts.length) continue;
      const canonical = parts.join(' ');
      if (phrases.has(canonical)) continue;
      phrases.add(canonical);
      if (!index.has(parts[0])) index.set(parts[0], []);
      index.get(parts[0]).push({ parts, label, domain, rank });
      const greek = /\p{Script=Greek}/u.test(canonical);
      const latin = /\p{Script=Latin}/u.test(canonical);
      stats[greek ? (latin ? 'mixed' : 'greek') : 'english']++;
      stats[label]++;
      stats.total++;
      stats.byDomain[domain] = (stats.byDomain[domain] || 0) + 1;
    }
  }
  const deep = (domain, rank, entries) => add('deep', domain, rank, entries);
  const shallow = (domain, rank, entries) => add('shallow', domain, rank, entries);

  // The actual activity takes precedence over subject matter. A thesis can be
  // the subject of an email and a meeting can be about a court case.
  deep('Research', TOPIC, `
    research|research paper|paper|papers|manuscript|manuscripts|thesis|dissertation|phd|ph d|chapter|chapters|abstract|literature|review article|journal article
    methodology|research methods|results section|discussion section|methods section|theoretical framework|hypothesis|hypotheses|experiment|experiments|protocol design|experimental design|lab work
    peer review|systematic review|scoping review|meta analysis|literature review|literature search|research proposal|grant proposal|grant application|case study|case studies|research question|doctoral research
    έρευνα|έρευνας|ερευνητική πρόταση|ερευνητικό έργο|ερευνητική εργασία|ερευνητικό ερώτημα|επιστημονικό άρθρο|επιστημονικά άρθρα|δημοσίευση|άρθρο|άρθρα|χειρόγραφο|διδακτορικό|διδακτορικού
    διατριβή|διατριβής|διπλωματική|διπλωματικής|πτυχιακή|πτυχιακής|κεφάλαιο|κεφάλαια|περίληψη|βιβλιογραφία|βιβλιογραφική ανασκόπηση|συστηματική ανασκόπηση|μετα ανάλυση
    ανασκόπηση βιβλιογραφίας|βιβλιογραφική έρευνα|μεθοδολογία|θεωρητικό πλαίσιο|ερευνητική υπόθεση|πείραμα|πειράματα|πειραματικός σχεδιασμός|πειραματική μελέτη|συζήτηση αποτελεσμάτων|ανάλυση αποτελεσμάτων
  `);
  deep('Research', TASK, `
    write paper|write a paper|write the paper|writing a paper|writing paper|write thesis|write my thesis|writing thesis|draft chapter|draft manuscript|revise manuscript|review paper|read paper|read a paper|read papers
    synthesise findings|synthesize findings|interpret results|design experiment|design experiments|review literature|respond to reviewers|response to reviewers|address reviewer comments
    συγγραφή άρθρου|συγγραφή διατριβής|συγγραφή διπλωματικής|συγγραφή κεφαλαίου|γράψε άρθρο|γράφω το άρθρο|γράφω άρθρο|διάβασε άρθρο|μελέτη άρθρου|συγγραφή paper|γράψιμο paper|διάβασμα paper|απάντηση στους κριτές
  `);
  deep('Mathematics', TOPIC, `
    maths|math|mathematics|algebra|linear algebra|calculus|geometry|trigonometry|number theory|probability|statistics|differential equations|equations|equation|theorem|theorems|proof|proofs|lemma
    integral|integrals|derivatives|linear systems|matrix algebra|numerical methods|numerical analysis|optimisation|optimization|differentiation|partial derivatives|discrete maths|mathematical modelling|mathematical modeling|ode|pde|pdes
    μαθηματικά|μαθηματικών|άλγεβρα|γραμμική άλγεβρα|λογισμός|γεωμετρία|τριγωνομετρία|θεωρία αριθμών|πιθανότητες|στατιστική|διαφορικές εξισώσεις|εξίσωση|εξισώσεις|θεώρημα|θεωρήματα|μαθηματική απόδειξη|λήμμα
    ολοκλήρωμα|ολοκληρώματα|παράγωγος|παράγωγοι|γραμμικά συστήματα|αριθμητικές μέθοδοι|αριθμητική ανάλυση|βελτιστοποίηση|διαφόριση|μερικές παράγωγοι|μαθηματική μοντελοποίηση
  `);
  deep('Mathematics', TASK, `
    εξαγωγή εξισώσεων|παραγωγή εξισώσεων|επίλυση εξισώσεων|παραγωγή εξίσωσης|εξαγωγή εξίσωσης
    prove|derive|derivation|solve|solving|solve equations|solve problems|write proof|work through proofs|problem solving|proof writing|απόδειξη θεωρήματος|αποδεικνύω|απόδειξε|λύσε|λύνω|επίλυση|λύση ασκήσεων|επίλυση προβλημάτων
  `);
  deep('Engineering', TOPIC, `
    stem|engineering|physics|mechanics|biomechanics|thermodynamics|fluid dynamics|solid mechanics|fracture mechanics|materials science|electromagnetism|quantum mechanics|signal processing|robotics|electronics|control theory
    finite elements|finite element|finite element analysis|finite element model|finite differences|fea|fem|cfd|cad|computer aided design|simulation|simulations|modelling|modeling|model validation|model calibration
    mesh|meshing|mesh convergence|convergence study|sensitivity analysis|uncertainty quantification|boundary conditions|phase field|constitutive model|solver|solvers|numerical model|firedrake|gmsh|abaqus|matlab|solidworks
    μηχανική|φυσική|βιομηχανική|εμβιομηχανική|θερμοδυναμική|ρευστομηχανική|μηχανική στερεών|μηχανική θραύσης|ηλεκτρομαγνητισμός|κβαντομηχανική|επεξεργασία σήματος|ρομποτική|ηλεκτρονικά κυκλώματα
    πεπερασμένα στοιχεία|πεπερασμένων στοιχείων|πεπερασμένες διαφορές|υπολογιστική μηχανική|μηχανολογικό σχέδιο|προσομοίωση|προσομοιώσεις|μοντελοποίηση|βαθμονόμηση|επικύρωση μοντέλου|πλέγμα|πλεγματοποίηση|σύγκλιση|ανάλυση ευαισθησίας|συνοριακές συνθήκες|καταστατικό μοντέλο
  `);
  deep('Science', TOPIC, `
    biology|chemistry|biochemistry|neuroscience|anatomy|physiology|astronomy|astrophysics|geology|ecology|climate science|genetics|bioinformatics|organic chemistry|molecular biology|scientific computing|scientific writing|laboratory report|lab report
    βιολογία|χημεία|βιοχημεία|νευροεπιστήμη|ανατομία|φυσιολογία|αστρονομία|αστροφυσική|γεωλογία|οικολογία|γενετική|βιοπληροφορική|οργανική χημεία|μοριακή βιολογία|επιστημονικοί υπολογισμοί|εργαστηριακή αναφορά
  `);
  deep('Software', TOPIC, `
    coding|programming|code|codebase|source code|software development|web development|app development|frontend|backend|architecture|database design|database schema|data structures|algorithm|algorithms|software engineering|computer science
    python|javascript|typescript|rust programming|c++|c#|c sharp|java|sql|react native|node js|django|flask|numpy|pandas|jupyter|unit tests|integration tests|regression tests|test suite|test cases|pull request|bug|bugs|api design
    κώδικας|κώδικα|κωδικοποίηση|προγραμματισμός|προγραμματισμός υπολογιστών|ανάπτυξη λογισμικού|ανάπτυξη εφαρμογής|βάσεις δεδομένων|βάση δεδομένων|δομές δεδομένων|αλγόριθμος|αλγορίθμου|αλγόριθμοι|αλγορίθμων|πληροφορική|πληροφορικής|αρχιτεκτονική λογισμικού|δοκιμές μονάδας|έλεγχος κώδικα
  `);
  deep('Software', TASK, `
    design algorithm|design an algorithm|design the algorithm|design algorithms|algorithm design|σχεδιασμός αλγορίθμου|σχεδιασμός αλγορίθμων|σχεδίαση αλγορίθμου
    debug|debugging|refactor|refactoring|implement|implementing|implementation|prototype|prototyping|optimise|optimize|code review|review code|write code|write tests|fix bug|fix bugs|fix a bug|fix the bug|bug fix|bug fixes|write a function|build a feature|build an app
    αποσφαλμάτωση|εντοπισμός σφαλμάτων|διόρθωση σφάλματος|διόρθωση σφαλμάτων|υλοποίηση|υλοποιώ|υλοποίησε|αναδιάρθρωση κώδικα|γράφω κώδικα|γράψε κώδικα|έλεγχος ορθότητας|διόρθωση bug
  `);
  deep('Data analysis', TOPIC, `
    data analysis|data science|dataset|datasets|data set|data sets|data processing|data exploration|data mining|data modelling|data modeling|data visualisation|data visualization|statistical analysis|regression|regression analysis|hypothesis testing|time series|machine learning|deep learning|neural network|neural networks|artificial intelligence
    feature engineering|training data|training model|model training|model evaluation|error analysis|data pipeline|dimensionality reduction|bayesian inference|plots|figures|charts|visualisations|visualizations
    ανάλυση δεδομένων|ανάλυση στοιχείων|επεξεργασία δεδομένων|εξερεύνηση δεδομένων|οπτικοποίηση|στατιστική ανάλυση|παλινδρόμηση|έλεγχος υποθέσεων|χρονοσειρές|μηχανική μάθηση|βαθιά μάθηση|νευρωνικά δίκτυα|τεχνητή νοημοσύνη|εκπαίδευση μοντέλου|αξιολόγηση μοντέλου|ανάλυση σφαλμάτων|διαγράμματα|γραφήματα
  `);
  deep('Data analysis', TASK, `
    train a neural network|train neural networks|build a model|develop a model|build a machine learning model|develop a machine learning model|train a machine learning model|train an ml model|build an ml model
    εκπαίδευση νευρωνικού δικτύου|εκπαίδευση νευρωνικών δικτύων|ανάπτυξη μοντέλου|εκπαίδευση μοντέλων|κατασκευή μοντέλου
    data cleaning|cleaning data|cleaning dataset|analyse|analyze|analysing|analyzing|analyse data|analyze data|visualise|visualize|fit model|fit a model|train model|train a model|αναλύω|ανάλυσε|αναλύσω|ανάλυση δεδομένων έρευνας|ερμηνεία αποτελεσμάτων
  `);
  deep('Law', TOPIC, `
    lease agreement|rental agreement|tenancy agreement|non-disclosure agreement|μισθωτήριο|μισθωτηρίου|σύμβαση μίσθωσης|σύμφωνο εμπιστευτικότητας
    law|legal research|legal analysis|legal opinion|legal advice|legal memorandum|legal memo|case law|caselaw|precedent|precedents|jurisprudence|legislation|statute|statutes|statutory interpretation|legal reasoning|case analysis|case brief
    civil law|criminal law|constitutional law|commercial law|contract law|company law|corporate law|employment law|international law|eu law|human rights law|property law|intellectual property|data protection law|civil procedure|criminal procedure
    litigation|pleadings|pleading|skeleton argument|defence statement|defense statement|witness statement|cross examination|court submission|written submissions|legal argument|legal arguments|trial preparation|hearing preparation|case strategy|legal strategy
    contract|contracts|contract review|contract drafting|agreement review|due diligence|legal drafting|legal writing|legal assessment|appeal brief|court judgment|court judgement|arbitration|legal interpretation|legal translation
    νομική|νομικά|νομικής|νομική έρευνα|νομική ανάλυση|νομική γνώμη|νομική γνωμοδότηση|γνωμοδότηση|γνωμοδοτήσεις|νομικό σημείωμα|σημείωμα υπόθεσης|νομικό ζήτημα|νομολογία|νομολογίας|νομοθεσία|νομοθεσίας|ερμηνεία νόμου|ερμηνεία διάταξης
    δίκαιο|δικαίου|αστικό δίκαιο|ποινικό δίκαιο|συνταγματικό δίκαιο|διοικητικό δίκαιο|εμπορικό δίκαιο|εργατικό δίκαιο|εταιρικό δίκαιο|διεθνές δίκαιο|ευρωπαϊκό δίκαιο|εμπράγματο δίκαιο|οικογενειακό δίκαιο|πνευματική ιδιοκτησία|πολιτική δικονομία|ποινική δικονομία
    δικογραφία|δικογραφίας|δικονομία|νομοσχέδιο|δικόγραφο|δικογράφου|δικόγραφα|αγωγή|αγωγής|αγωγές|έφεση|έφεσης|αναίρεση|αναίρεσης|υπόμνημα|υπομνήματος|ένσταση|ένστασης|ανακοπή|ανακοπής|ασφαλιστικά μέτρα|εξώδικο|εξωδίκου|υπεράσπιση|αγόρευση|αγόρευσης|δικανική επιχειρηματολογία
    σύμβαση|συμβάσεις|σύμβασης|συμβάσεων|συμφωνητικό|συμφωνητικού|συμβόλαιο|συμβολαίου|νομικός έλεγχος|προετοιμασία δίκης|προετοιμασία δικαστηρίου|δικαστική απόφαση|δικαστικές αποφάσεις|αποφάσεις δικαστηρίων|διαιτησία
  `);
  deep('Law', TASK, `
    administrative law|administrative litigation|administrative procedure|legal submissions|legal reasoning memo|contract negotiation|νομικός συλλογισμός|σύνταξη προτάσεων|σύνταξη ένστασης|σύνταξη ανακοπής
    draft a legal opinion|draft contract|draft a contract|draft agreement|draft legal memo|draft pleadings|prepare legal opinion|review contract|review a contract|review contracts|negotiate contract|prepare argument|prepare for trial|prepare for hearing|analyse case law|analyze case law|research case law|review case law
    σύνταξη σύμβασης|σύνταξη συμβολαίου|σύνταξη συμφωνητικού|σύνταξη αγωγής|σύνταξη δικογράφου|σύνταξη υπομνήματος|σύνταξη εξωδίκου|σύνταξη έφεσης|σύνταξη γνωμοδότησης|έλεγχος σύμβασης|έλεγχος συμβάσεων|μελέτη νομολογίας|έρευνα νομολογίας|μελέτη δικογραφίας|μελέτη υπόθεσης
  `);
  deep('Study', TOPIC, `
    study|studying|revision|coursework|homework|problem set|problem sets|exam preparation|exam prep|exam revision|practice questions|practice problems|practice exam|lesson plan|lecture notes|lesson preparation|lesson planning|flashcards|active recall|deliberate practice|textbook|tutorial exercises|language learning
    μελέτη|διάβασμα|διαβάζω|διαβάσω|διάβασε|επανάληψη|ασκήσεις|ασκήσεων|εργασίες μαθήματος|προετοιμασία εξετάσεων|προετοιμασία μαθήματος|σχέδιο μαθήματος|σημειώσεις μαθήματος|λύση θεμάτων|εξάσκηση|εκμάθηση|ενεργή ανάκληση|ξένη γλώσσα
  `);
  deep('Writing', TOPIC, `
    essay|essays|book chapter|report writing|technical writing|creative writing|copywriting|storytelling|screenplay|novel|poem|book draft|first draft|outline|blog post|article draft|presentation design|presentation slides|slide deck|speech writing|cover letter|personal statement
    συγγραφή|γράψιμο|δοκίμιο|δοκίμια|έκθεση|σύνταξη αναφοράς|συγγραφή βιβλίου|δημιουργική γραφή|σενάριο|μυθιστόρημα|ποίημα|προσχέδιο|διάγραμμα παρουσίασης|διαφάνειες|προετοιμασία παρουσίασης|συνοδευτική επιστολή
  `);
  deep('Design', TOPIC, `
    creative work|graphic design|product design|interface design|ux design|ui design|wireframe|wireframes|mockup|illustration|storyboard|video editing|music composition|compose music|design system|design review|design concept|business strategy|strategic planning|business plan|financial model|financial modelling
    γραφιστική|σχεδιασμός προϊόντος|σχεδιασμός εφαρμογής|εικονογράφηση|σύνθεση μουσικής|μοντάζ|επεξεργασία βίντεο|σχεδίαση|στρατηγική|στρατηγικός σχεδιασμός|επιχειρηματικό σχέδιο|οικονομικό μοντέλο
  `);
  deep('Focused work', TASK, `deep work|focused work|βαθιά εργασία|δουλειά σε βάθος|συγκεντρωμένη εργασία`);
  deep('Writing', GENERIC, `write|writing|draft|drafting|edit|editing|rewrite|revise|proofread|γράφω|γράψε|γράψω|σύνταξη|επιμέλεια|διόρθωση`);
  deep('Study', GENERIC, `read|reading|learn|learning|prepare|ανάγνωση|προετοιμασία|μάθηση`);
  deep('Data analysis', GENERIC, `analysis|ανάλυση`);
  deep('Design', GENERIC, `design|designing|σχεδιασμός`);
  shallow('Communication', TASK, `
    έλεγχος εισερχομένων|εισερχομένων|διαχείριση εισερχομένων
    email|emails|e mail|e mails|emailing|inbox|inboxes|mail|mails|mailbox|newsletter|newsletters|outlook|gmail|correspondence|reply|replies|replying|respond to email|respond to emails|send email|send emails|send an email|write email|write an email|write emails|check email|check emails|read emails|answer emails|inbox zero|clear inbox
    messages|message|messaging|texts|text messages|sms|chat|slack|whatsapp|messenger|viber|notifications|voicemail|follow up|follow ups|followup|phone call|phone calls|call|calls|callback|call back|contact client|remind|reminders
    μέιλ|μέιλς|ιμέιλ|ι μέιλ|ηλεκτρονικό ταχυδρομείο|εισερχόμενα|αλληλογραφία|αλληλογραφίας|έλεγχος email|έλεγχος emails|απάντηση email|απάντηση σε email|απάντηση σε emails|γράψε email|σύνταξη email|αποστολή email|στείλε email|απάντηση σε μέιλ
    μήνυμα|μηνύματα|μηνυμάτων|απάντηση σε μηνύματα|ειδοποιήσεις|τηλεφώνημα|τηλεφωνήματα|τηλέφωνα|τηλέφωνο|τηλεφωνική επικοινωνία|τηλεφωνικές κλήσεις|κλήση|κλήσεις|πάρε τηλέφωνο|επικοινωνία με πελάτη|υπενθύμιση|υπενθυμίσεις
  `);
  shallow('Meetings', TASK, `
    schedule meeting|schedule a meeting|book meeting|arrange meeting|meeting|meetings|team meeting|staff meeting|meeting minutes|meeting notes|meeting agenda|catch up|catchup|check in|stand up|standup|daily sync|video call|conference call|zoom call|teams call|zoom meeting|appointment|appointments|calendar|calendar invite
    μίτινγκ|συνάντηση|συναντήσεις|συνάντησης|σύσκεψη|συσκέψεις|σύσκεψης|ραντεβού|τηλεδιάσκεψη|τηλεδιασκέψεις|πρακτικά συνάντησης|πρακτικά συνεδρίασης|οργάνωση συνάντησης|προγραμματισμός συνάντησης|προγραμματισμός ραντεβού|κλείσιμο ραντεβού|κλείσε ραντεβού|ημερολόγιο|πρόσκληση
  `);
  shallow('Admin', TASK, `
    shallow work|routine tasks|admin|administration|administrative|admin tasks|admin work|paperwork|paper work|forms|fill out|fill in|submit form|complete form|data entry|record keeping|filing|file documents|file management|organise files|organize files|rename files|sort files|paper filing|documentation update
    booking|bookings|book tickets|book flights|book hotel|book appointment|reservations|reschedule|scheduling|schedule|agenda|daily planning|plan day|plan my day|plan tomorrow|weekly planning|to do list|todo list|task list|update calendar|update tracker|status update|timesheet|timesheets|attendance|registration|register for
    print|printing|printout|photocopy|photocopies|scanning|scan documents|scan contract|scan paperwork|fax|upload|uploading|download|downloading|backup|back up|archive|archiving|formatting|format paper|format thesis|format references|format document|citations formatting|reference formatting|submit|submission|send|sending|forward to|forward email|collect signatures|sign contract|sign a contract|sign documents|sign forms
    επιφανειακή εργασία|διοικητικά|διοικητικές εργασίες|διοικητική εργασία|γραμματειακή υποστήριξη|γραφειοκρατία|χαρτούρα|δικαιολογητικά|αιτήσεις|υποβολή|συμπλήρωση φόρμας|συμπλήρωση αίτησης|καταχώριση|καταχώρηση|εισαγωγή δεδομένων|αρχειοθέτηση|ταξινόμηση|οργάνωση αρχείων|μετονομασία αρχείων|τακτοποίηση εγγράφων
    κράτηση|κρατήσεις|εισιτήρια|κλείσιμο εισιτηρίων|πρόγραμμα ημέρας|οργάνωση ημέρας|προγραμματισμός ημέρας|προγραμματισμός εβδομάδας|λίστα εργασιών|λίστα εκκρεμοτήτων|ενημέρωση ημερολογίου|παρουσιολόγιο|εγγραφή σε
    εκτύπωση|εκτυπώσεις|εκτυπώνω|εκτύπωσε|φωτοτυπίες|φωτοτυπία|σάρωση εγγράφων|σκανάρισμα|ανέβασμα|κατέβασμα|αντίγραφα ασφαλείας|μορφοποίηση|μορφοποίηση βιβλιογραφίας|αποστολή|στείλε|στείλω|στέλνω|υπογραφή σύμβασης|υπογραφή εγγράφων|συγκέντρωση δικαιολογητικών
  `);
  shallow('Law admin', TASK, `
    court filing|file pleadings|file an appeal|court fee|court fees|court date|court calendar|court registry|client intake|client call|legal billing|case filing|case scheduling|docket update
    κατάθεση δικογράφου|κατάθεση αγωγής|κατάθεση έφεσης|κατάθεση εγγράφων|κατάθεση αίτησης|κατάθεση στο δικαστήριο|γραμματεία δικαστηρίου|ορισμός δικασίμου|έλεγχος δικασίμου|παράβολο|παράβολα|δικαστικά έξοδα|επιδόσεις|ραντεβού με πελάτη
  `);
  shallow('Finance', TASK, `
    pay a bill|pay the bill|pay the bills|electricity bill|utility bill|utility bills|gas bill|water bill|phone bill
    invoice|invoices|invoicing|billing|bill payment|pay bills|pay rent|payments|bank transfer|banking|receipt|receipts|reimbursement|expenses|expense report|expense claim|payroll|bookkeeping|tax return|tax forms|accounting admin|check balance|renew subscription|cancel subscription|subscriptions
    τιμολόγιο|τιμολόγια|τιμολογίων|τιμολόγηση|έκδοση τιμολογίου|πληρωμή|πληρωμές|πληρώνω|πλήρωσε|λογαριασμοί|λογαριασμών|τραπεζική μεταφορά|έμβασμα|εμβάσματα|έξοδα|έξοδα μετακίνησης|μισθοδοσία|φορολογική δήλωση|ανανέωση συνδρομής|ακύρωση συνδρομής
  `);
  shallow('Errands', TASK, `
    errands|chores|housework|housekeeping|cleaning|tidying|tidy desk|clean desk|clean room|clean kitchen|laundry|washing up|wash dishes|dishes|groceries|grocery shopping|shopping|shopping list|supermarket|order supplies|pick up parcel|collect parcel|post office|take out rubbish|take out trash|meal prep|cooking
    δουλειές σπιτιού|ψώνια|ψωνίζω|σούπερ μάρκετ|σουπερμάρκετ|λίστα αγορών|παραγγελία|παραγγελίες|ταχυδρομείο|παραλαβή δέματος|καθάρισμα|καθαριότητα|συμμάζεμα|τακτοποίηση|πλύσιμο πιάτων|πιάτα|πλυντήριο|σιδέρωμα|σκούπισμα|σκουπίδια|μαγείρεμα|προετοιμασία γευμάτων
  `);
  shallow('Social media', TASK, `
    social media|instagram|facebook|tiktok|linkedin|scrolling|check social media|browse feed|post update|schedule posts|κοινωνικά δίκτυα|μέσα κοινωνικής δικτύωσης|ανάρτηση|αναρτήσεις|σκρολάρισμα
  `);

  // Everyday verbs and inflections. Require word boundaries and prefer a
  // concrete action over a topic. Do not equate any arbitrary prefix with a verb.
  deep('Research', TASK, `
    interpret results|interpret the results|interpretation of results|investigate why|find out why|work out why|figure out why|explain why|assess whether|test whether|compare results|compare the results|evaluate the model|design experiments|design an experiment|critically review|synthesise|synthesize|critique|formulate|derive|investigate the cause
    ερμηνεία αποτελεσμάτων|ερμηνεία των αποτελεσμάτων|ερμηνεία των αποκλίσεων|ερμηνεύσω|διερεύνηση|διερευνήσω|μελετήσω|αξιολογήσω|συγκρίνω|εξηγήσω|βρω γιατί|να βρω πώς|να καταλάβω γιατί|να ελέγξω αν|έλεγχος υπόθεσης|σχεδιασμός πειράματος|σχεδιασμός πειραμάτων|ανάλυση πειράματος|αναλύσω|διασταύρωση στοιχείων|τεκμηρίωση αποτελεσμάτων
  `);
  deep('Mathematics', TASK, `
    calculate|recalculate|compute the|quantify|estimate the error|derive the|solve for|solve a system|prove that|disprove|deduce|integrate the equation|minimise the|maximize the|differentiate the
    αποδείξω|αποδείξουμε|αποδείξεις θεωρημάτων|αποδείξτε|λύσω|λύσουμε|λύσε την|να υπολογίσω|υπολογισμός|υπολογισμοί|υπολογίσω|επιλύσω|παραγωγίσω|ολοκληρώματα|παραγοντοποίηση|απλοποίηση εξίσωσης
  `);
  deep('Engineering', TOPIC, `
    fluid flow|diffusion|sensor drift|mesh quality|bending stress|material properties|load case|flow rate|beam deflection|thermal stress|boundary layer|control system|circuit design|free body diagram|error bounds|στατική ανάλυση|παραμόρφωση|πιέσεις|ταλαντώσεις|ρευστομηχανική|οριακή συνθήκη|σφάλμα μέτρησης|μεταφορά θερμότητας|ροή ρευστού|προσομοίωσης|προσομοιώσεων|πεπερασμένων στοιχείων
  `);
  deep('Software', TASK, `
    fix bug|fix the bug|fix failing|fix broken|implement|profile the|refactor|write unit tests|write tests|investigate failure|investigate a failure|reproduce the bug|optimise|optimize|troubleshoot|diagnose|redesign|resolve race condition|add support for|build a model|build a parser
    υλοποίηση|υλοποιήσω|διορθώσω το σφάλμα|διορθώσω το bug|φτιάξω τον κώδικα|γράψω κώδικα|εντοπίσω το σφάλμα|βελτιστοποιήσω|λύσω το bug|να σχεδιάσω|να εντοπίσω|ανασχεδιασμός|αποσφαλμάτωση|να κάνω debug
  `);
  deep('Law', TOPIC, `
    enforceability|liability|copyright|arbitration|tort|indemnity|indemnities|covenants|subletting|jurisdiction|negligence|precedents|unfair dismissal|settlement terms|submissions on liability|burden of proof|noncompete|grounds of appeal|grounds for appeal|breach of contract|damages claim|legal reasoning|legal argument|case strategy|defence strategy|licensing clause
    νομολογίας|παραγραφή|παραγραφεί|παραγράφεται|αντισυνταγματικότητα|συνταγματικότητα|δικαιοδοσία|νομιμότητα|εγκυρότητα σύμβασης|ανακοπής|αστική ευθύνη|ευθύνεται|συμβατική ευθύνη|υπερασπιστική|αντισυμβαλλόμενος|καταγγελία σύμβασης|καταχρηστική απόλυση|καταχρηστικότητα|ακυρότητα|ρήτρες|ρήτρας|ποινικού κώδικα|ένδικου μέσου|δικογράφων|δικογράφου|αποζημίωσης|υπομνήματος|εξωδίκου|διατάξεων
  `);
  deep('Law', TASK, `
    draft a clause|redraft|redrafting|interpret the statute|interpret a clause|build a defence|prepare a defence|prepare arguments|prepare submissions|review a clause|revise the contract|compare judgments|compare rulings|αντιπαραβολή|νομική αξιολόγηση|νομική τεκμηρίωση|θεμελίωση αξίωσης|συντάξω αγωγή|συντάξω υπόμνημα|συντάξω γνωμοδότηση|ετοιμάσω την αγόρευση
  `);
  deep('Writing', TOPIC, `
    conclusion section|concluding paragraph|opening paragraph|final chapter|first chapter|draft chapter|methodology section|discussion section|related work|διατριβής|πτυχιακής|συγγραφή κεφαλαίου|εισαγωγής|επίλογο|επίλογος|συμπεράσματα|συζήτηση αποτελεσμάτων|προσχέδιο
  `);
  shallow('Admin', TASK, `
    rename|renaming|reorganise files|sort files|tidy up|sort folders|move files|move folders|save a copy|export as pdf|convert to pdf|scan and file|scan the|scan a|photocopy|print out|print the|printer paper|refill printer|order supplies|restock|courier|dispatch|drop off|pick up|badge renewal|confirm numbers|confirm lunch|sign in sheet|book a room|book the room|reserve a room|book travel|collect documents|collect copies|attach documents|phone directory
    κλείσω αίθουσα|κλείσιμο αίθουσας|κλείσω ραντεβού|ανανεώσω την κάρτα|ανανεώσω τη συνδρομή|να τυπώσω|τυπώσω|εκτυπώσω|ανεβάσω|κατεβάσω|αρχειοθετήσω|σκανάρω|να ταξινομήσω τα αρχεία|αντίγραφα|επικύρωση αντιγράφων|να κλείσω εισιτήρια|κλείσω εισιτήρια|να υποβάλω|υποβάλω αίτηση|συμπληρώσω τη φόρμα|μετονομάσω|ταξινομήσω τα έγγραφα|κλείσω τραπέζι
  `);
  shallow('Communication', TASK, `
    forward|forwarding|mailing list|mailing lists|send out|circulate|inbox zero|answer messages|follow up with|follow up on|check messages|return calls|return a call|phone the|contact the|contact client|send reminder|remind the|confirm attendance|chase up|send a reminder|send the link
    προώθηση|προωθήσω|στείλω μήνυμα|να απαντήσω|απαντήσω στα|να καλέσω|να τηλεφωνήσω|τηλεφωνήματα|εισερχομένων|αλληλογραφίας|να ενημερώσω|υπενθύμιση|τηλεφωνική επικοινωνία|αποστολή αρχείων|απαντήσεις σε μηνύματα
  `);
  shallow('Finance', TASK, `
    πληρώσω|εξόφληση|λογαριασμών|τιμολόγια πελατών|τιμολογίου|αποδείξεις σε σειρά|ταξινόμηση αποδείξεων|έξοδα μετακίνησης|έξοδα μήνα|πληρωμές|reconcile receipts|file receipts|submit expenses|collect receipts|pay the invoice|pay the bills|settle invoice|claim expenses|process invoices|send invoices
  `);
  shallow('Errands', TASK, `
    παραγγείλω|αγοράσω|να ψωνίσω|να παραλάβω|να παραδώσω τα δέματα|να πάρω το δέμα|να πάω στο ταχυδρομείο|να βάλω πλυντήριο|laundry|grocery run|order groceries|buy supplies|collect parcel|pick up parcel
  `);

  const splitWords = new Set(['and','or','then','plus','also','και','μετά','επίσης','έπειτα'].map(key));
  const splitMark = /[&,;|/\n•+]/u;
  const empty = (domain = '') => ({ label: 'unknown', match: '', domain });

  // More specific phrases win at the same position. Between equally strong
  // tasks the first action wins, e.g. "email about drafting a contract".
  function clause(tokens) {
    let best;
    for (let i = 0; i < tokens.length; i++) {
      for (const rule of index.get(tokens[i].key) || []) {
        if (best && rule.rank < best.rank) continue;
        if (best && rule.rank === best.rank) {
          if (best.i < i && rule.rank === TASK) continue;
          if (rule.parts.length <= best.parts.length) continue;
        }
        if (!rule.parts.every((part, j) => part === tokens[i + j]?.key)) continue;
        best = { ...rule, i };
      }
    }
    if (!best) return null;
    const match = tokens.slice(best.i, best.i + best.parts.length).map(word => word.raw).join(' ');
    return { label: best.label, domain: best.domain, match, rank: best.rank };
  }

  function classify(text) {
    if (typeof text !== 'string') return empty();
    const source = text.slice(0, 300);
    let current = [], previous = 0;
    const hits = [];
    function flush() {
      const result = clause(current);
      if (result) hits.push(result);
      current = [];
    }
    for (const word of words(source)) {
      if (splitMark.test(source.slice(previous, word.start))) flush();
      previous = word.end;
      // Greek “ή” separates alternatives. Keep the unaccented article “η”.
      if (splitWords.has(word.key) || word.raw.normalize('NFC').toLowerCase() === 'ή') flush();
      else current.push(word);
    }
    flush();
    if (!hits.length) return empty();
    // A standalone generic verb can share an object in the following clause
    // ("read and reply to emails"). Two identifiable tasks need a user choice.
    const best = hits.reduce((a, b) => a.rank >= b.rank ? a : b);
    if (hits.some(hit => hit.label !== best.label && hit.rank > GENERIC)) return empty('Mixed');
    return { label: best.label, match: best.match, domain: best.domain };
  }

  stats.byDomain = Object.freeze(stats.byDomain);
  return Object.freeze({ classify, stats: Object.freeze(stats) });
});
