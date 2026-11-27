INSERT
    OR IGNORE INTO learning_areas (
        id,
        curriculum_id,
        code,
        name,
        description,
        sort_order
    )
VALUES (
        'cbe-environmental',
        'kenya-cbe-curriculum',
        'ENV',
        'Environment and Community',
        'Environmental awareness, citizenship and community wellbeing.',
        40
    ),
    (
        'cbe-creative',
        'kenya-cbe-curriculum',
        'CRE',
        'Creative Arts and Sports',
        'Creative expression, performance, physical literacy and sports.',
        50
    ),
    (
        'cbe-home',
        'kenya-cbe-curriculum',
        'HOS',
        'Home Science',
        'Nutrition, hygiene, clothing and household management.',
        60
    ),
    (
        'cbe-agriculture',
        'kenya-cbe-curriculum',
        'AGR',
        'Agriculture',
        'Sustainable food production, agribusiness and environmental stewardship.',
        70
    ),
    (
        'cbe-computer',
        'kenya-cbe-curriculum',
        'ICT',
        'Computer Science and Information Technology',
        'Computational thinking, programming, networks and digital citizenship.',
        80
    );
INSERT
    OR IGNORE INTO curriculum_strands (id, learning_area_id, code, name, sort_order)
VALUES (
        'cbe-mat-number',
        'cbe-mathematics',
        'MAT-NUM',
        'Number and Numeration',
        10
    ),
    (
        'cbe-mat-measurement',
        'cbe-mathematics',
        'MAT-MEA',
        'Measurement and Geometry',
        20
    ),
    (
        'cbe-mat-data',
        'cbe-mathematics',
        'MAT-DATA',
        'Data Handling and Probability',
        30
    ),
    (
        'cbe-eng-listening',
        'cbe-english',
        'ENG-LIS',
        'Listening and Speaking',
        10
    ),
    (
        'cbe-eng-reading',
        'cbe-english',
        'ENG-REA',
        'Reading and Comprehension',
        20
    ),
    (
        'cbe-eng-writing',
        'cbe-english',
        'ENG-WRI',
        'Writing and Composition',
        30
    ),
    (
        'cbe-sci-inquiry',
        'cbe-sciences',
        'SCI-INQ',
        'Scientific Inquiry',
        10
    ),
    (
        'cbe-sci-life',
        'cbe-sciences',
        'SCI-LIF',
        'Living Things and Their Environment',
        20
    ),
    (
        'cbe-sci-matter',
        'cbe-sciences',
        'SCI-MAT',
        'Matter, Energy and Technology',
        30
    ),
    (
        'cbe-ict-digital',
        'cbe-computer',
        'ICT-DIG',
        'Digital Literacy and Safety',
        10
    ),
    (
        'cbe-ict-computing',
        'cbe-computer',
        'ICT-CMP',
        'Computational Thinking and Programming',
        20
    );
INSERT
    OR IGNORE INTO curriculum_sub_strands (id, strand_id, code, name, sort_order)
VALUES (
        'cbe-mat-number-whole',
        'cbe-mat-number',
        'MAT-NUM-WHOLE',
        'Whole Numbers, Fractions and Decimals',
        10
    ),
    (
        'cbe-mat-number-operations',
        'cbe-mat-number',
        'MAT-NUM-OPS',
        'Operations and Problem Solving',
        20
    ),
    (
        'cbe-mat-measurement-length',
        'cbe-mat-measurement',
        'MAT-MEA-LENGTH',
        'Length, Area and Volume',
        10
    ),
    (
        'cbe-mat-data-collection',
        'cbe-mat-data',
        'MAT-DATA-COLLECT',
        'Data Collection and Representation',
        10
    ),
    (
        'cbe-eng-listening-oral',
        'cbe-eng-listening',
        'ENG-LIS-ORAL',
        'Listening for Meaning and Oral Communication',
        10
    ),
    (
        'cbe-eng-reading-inference',
        'cbe-eng-reading',
        'ENG-REA-INF',
        'Reading Fluency and Inference',
        10
    ),
    (
        'cbe-eng-writing-genre',
        'cbe-eng-writing',
        'ENG-WRI-GENRE',
        'Text Types and Composition',
        10
    ),
    (
        'cbe-sci-inquiry-process',
        'cbe-sci-inquiry',
        'SCI-INQ-PROC',
        'Planning, Investigating and Communicating',
        10
    ),
    (
        'cbe-sci-life-ecology',
        'cbe-sci-life',
        'SCI-LIF-ECO',
        'Interdependence and Conservation',
        10
    ),
    (
        'cbe-sci-matter-energy',
        'cbe-sci-matter',
        'SCI-MAT-ENE',
        'Forms and Transfer of Energy',
        10
    ),
    (
        'cbe-ict-digital-citizenship',
        'cbe-ict-digital',
        'ICT-DIG-CIT',
        'Responsible Digital Citizenship',
        10
    ),
    (
        'cbe-ict-computing-algorithms',
        'cbe-ict-computing',
        'ICT-CMP-ALG',
        'Algorithms and Coding',
        10
    );
INSERT
    OR IGNORE INTO curriculum_competencies (id, curriculum_id, code, name, description)
VALUES (
        'cbe-comp-communication',
        'kenya-cbe-curriculum',
        'COMMUNICATION',
        'Communication and Collaboration',
        'Express ideas accurately and collaborate constructively.'
    ),
    (
        'cbe-comp-critical',
        'kenya-cbe-curriculum',
        'CRITICAL_THINKING',
        'Critical Thinking and Problem Solving',
        'Analyse evidence, evaluate alternatives and solve problems.'
    ),
    (
        'cbe-comp-creativity',
        'kenya-cbe-curriculum',
        'CREATIVITY',
        'Creativity and Imagination',
        'Generate original, useful and context-appropriate ideas.'
    ),
    (
        'cbe-comp-citizenship',
        'kenya-cbe-curriculum',
        'CITIZENSHIP',
        'Citizenship',
        'Participate responsibly in community and democratic life.'
    ),
    (
        'cbe-comp-digital',
        'kenya-cbe-curriculum',
        'DIGITAL_CITIZENSHIP',
        'Digital Literacy',
        'Use digital tools safely, ethically and productively.'
    ),
    (
        'cbe-comp-learning',
        'kenya-cbe-curriculum',
        'LIFE_LONG_LEARNING',
        'Learning to Learn',
        'Set goals, monitor progress and improve from feedback.'
    ),
    (
        'cbe-comp-self',
        'kenya-cbe-curriculum',
        'SELF_EFFICACY',
        'Self-Efficacy',
        'Build confidence and exercise personal agency.'
    );
INSERT
    OR IGNORE INTO curriculum_learning_outcomes (
        id,
        sub_strand_id,
        code,
        title,
        description,
        grade_band,
        age_band,
        sort_order
    )
VALUES (
        'cbe-mat-number-whole-outcome',
        'cbe-mat-number-whole',
        'MAT-NUM-WHOLE-1',
        'Apply whole numbers, fractions and decimals',
        'Represent, compare and apply whole numbers, fractions and decimals in authentic situations.',
        'lower-primary to secondary',
        '6-18',
        10
    ),
    (
        'cbe-mat-data-collection-outcome',
        'cbe-mat-data-collection',
        'MAT-DATA-COLLECT-1',
        'Interpret and present data',
        'Collect, represent and interpret data for decisions in familiar contexts.',
        'primary to senior-school',
        '8-18',
        10
    ),
    (
        'cbe-eng-listening-oral-outcome',
        'cbe-eng-listening-oral',
        'ENG-LIS-ORAL-1',
        'Communicate orally with purpose',
        'Listen attentively and communicate ideas clearly for different audiences and purposes.',
        'all grades',
        '4-18',
        10
    ),
    (
        'cbe-sci-inquiry-process-outcome',
        'cbe-sci-inquiry-process',
        'SCI-INQ-PROC-1',
        'Conduct safe scientific inquiry',
        'Ask questions, plan investigations, collect evidence and communicate findings safely.',
        'primary to senior-school',
        '8-18',
        10
    ),
    (
        'cbe-ict-digital-citizenship-outcome',
        'cbe-ict-digital-citizenship',
        'ICT-DIG-CIT-1',
        'Use technology responsibly',
        'Use digital tools securely and respect privacy, authorship and online wellbeing.',
        'all grades',
        '6-18',
        10
    ),
    (
        'cbe-ict-computing-algorithms-outcome',
        'cbe-ict-computing-algorithms',
        'ICT-CMP-ALG-1',
        'Design computational solutions',
        'Break problems into steps and develop, test and refine algorithms or programs.',
        'primary to senior-school',
        '8-18',
        10
    );
INSERT
    OR IGNORE INTO outcome_competencies (outcome_id, competency_id)
VALUES (
        'cbe-mat-number-whole-outcome',
        'cbe-comp-critical'
    ),
    (
        'cbe-mat-number-whole-outcome',
        'cbe-comp-learning'
    ),
    (
        'cbe-mat-data-collection-outcome',
        'cbe-comp-critical'
    ),
    (
        'cbe-mat-data-collection-outcome',
        'cbe-comp-digital'
    ),
    (
        'cbe-eng-listening-oral-outcome',
        'cbe-comp-communication'
    ),
    (
        'cbe-eng-listening-oral-outcome',
        'cbe-comp-self'
    ),
    (
        'cbe-sci-inquiry-process-outcome',
        'cbe-comp-critical'
    ),
    (
        'cbe-sci-inquiry-process-outcome',
        'cbe-comp-creativity'
    ),
    (
        'cbe-ict-digital-citizenship-outcome',
        'cbe-comp-digital'
    ),
    (
        'cbe-ict-digital-citizenship-outcome',
        'cbe-comp-citizenship'
    ),
    (
        'cbe-ict-computing-algorithms-outcome',
        'cbe-comp-critical'
    ),
    (
        'cbe-ict-computing-algorithms-outcome',
        'cbe-comp-creativity'
    );