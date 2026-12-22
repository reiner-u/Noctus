import type { Property, PropertyOption, BoardEntry, CellValue } from '@/lib/types';

export interface CourseGrade {
    // null is the "no course picked" group, rows that have a grade but
    // haven't been assigned to anything yet.
    optionId: string | null;
    label: string;
    color: string | null;
    // The average so far, out of 100. null when nothing's been graded.
    average: number | null;
    // True when the average is a plain mean because none of the graded
    // items have a weight.
    isUnweighted: boolean;
    // Points banked towards the final grade, same math as GradeCell's
    // per-row "= X pts", just added up.
    earned: number;
    // How much of the course has been graded, and how much has been
    // entered in total (including items still waiting on a grade).
    gradedWeight: number;
    totalWeight: number;
    // Graded items left out of a weighted average for having no weight.
    skippedCount: number;
}

// The select column that most likely holds the course. Boards are fully
// dynamic so there's no guaranteed Course column, this goes by name
// first and falls back to the first select column. It's only a default,
// the summary lets you pick a different one.
export function findCourseProperty(properties: Property[]): Property | undefined {
    const selects = properties.filter((p) => p.type === 'select');
    return selects.find((p) => /\b(course|class|subject)\b/i.test(p.name)) ?? selects[0];
}

export function getCourseGrades(
    courseProperty: Property,
    properties: Property[],
    propertyOptions: PropertyOption[],
    entries: BoardEntry[],
    cellValues: CellValue[]
): CourseGrade[] {
    const gradePropertyIds = new Set(properties.filter((p) => p.type === 'grade').map((p) => p.id));

    const courseByEntry = new Map<string, string | null>();
    entries.forEach((entry) => courseByEntry.set(entry.id, null));
    cellValues.forEach((cv) => {
        if (cv.property_id === courseProperty.id && courseByEntry.has(cv.entry_id)) {
            courseByEntry.set(cv.entry_id, cv.value_option_id);
        }
    });

    // If a board has more than one grade column, every one of them
    // counts, each cell is just another graded item for that course.
    const itemsByCourse = new Map<string | null, CellValue[]>();
    cellValues.forEach((cv) => {
        if (!gradePropertyIds.has(cv.property_id) || !courseByEntry.has(cv.entry_id)) return;
        if (cv.value_grade === null && cv.value_weight === null) return;
        const courseId = courseByEntry.get(cv.entry_id) ?? null;
        const items = itemsByCourse.get(courseId) ?? [];
        items.push(cv);
        itemsByCourse.set(courseId, items);
    });

    // Going through the options (rather than the map) keeps courses in
    // the order they're listed on the column, with "No course" last.
    const groups: { id: string | null; label: string; color: string | null }[] = [
        ...propertyOptions
            .filter((opt) => opt.property_id === courseProperty.id)
            .map((opt) => ({ id: opt.id, label: opt.label, color: opt.color })),
        { id: null, label: `No ${courseProperty.name.toLowerCase()}`, color: null },
    ];

    return groups.flatMap((group) => {
        const items = itemsByCourse.get(group.id);
        return items ? [{ optionId: group.id, label: group.label, color: group.color, ...summarize(items) }] : [];
    });
}

function summarize(items: CellValue[]) {
    let earned = 0;
    let gradedWeight = 0;
    let totalWeight = 0;
    let gradeSum = 0;
    let gradedCount = 0;
    let skippedCount = 0;

    for (const { value_grade: grade, value_weight: weight } of items) {
        if (weight !== null) totalWeight += weight;
        if (grade === null) continue;
        gradeSum += grade;
        gradedCount += 1;
        if (weight === null) {
            skippedCount += 1;
        } else {
            earned += (grade * weight) / 100;
            gradedWeight += weight;
        }
    }

    // Dividing by the weight graded so far, not by 100, is what makes
    // this "how am I doing right now". Otherwise a 90 on a 20% midterm
    // would read as an 18.
    if (gradedWeight > 0) {
        return { average: (earned / gradedWeight) * 100, isUnweighted: false, earned, gradedWeight, totalWeight, skippedCount };
    }

    // No usable weights, a plain average is still better than nothing.
    return {
        average: gradedCount > 0 ? gradeSum / gradedCount : null,
        isUnweighted: gradedCount > 0,
        earned,
        gradedWeight,
        totalWeight,
        skippedCount: 0,
    };
}
