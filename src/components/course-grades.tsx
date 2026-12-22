'use client'

import { useState } from 'react';
import type { Property, PropertyOption, BoardEntry, CellValue } from '@/lib/types';
import { findCourseProperty, getCourseGrades } from '@/lib/course-grades';
import { getOptionColor } from '@/lib/option-colors';

interface CourseGradesProps {
    properties: Property[];
    propertyOptions: PropertyOption[];
    entries: BoardEntry[];
    cellValues: CellValue[];
}

// Weights are usually whole numbers but don't have to be, this shows
// 12.5 as 12.5 and 20 as 20, and hides floating point leftovers.
function formatNumber(value: number): string {
    return String(Number(value.toFixed(1)));
}

export function CourseGrades({ properties, propertyOptions, entries, cellValues }: CourseGradesProps) {
    // Only set once a different column is picked by hand, until then the
    // default is worked out fresh, so renaming or adding a Course column
    // gets picked up on its own.
    const [pickedId, setPickedId] = useState<string | null>(null);

    const selectProperties = properties.filter((p) => p.type === 'select');
    const courseProperty = selectProperties.find((p) => p.id === pickedId) ?? findCourseProperty(properties);

    // Boards that don't track grades shouldn't have to look at this.
    if (!courseProperty || !properties.some((p) => p.type === 'grade')) return null;

    const courses = getCourseGrades(courseProperty, properties, propertyOptions, entries, cellValues);

    return (
        <section className="mt-6 max-w-3xl">
            <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="font-semibold">Grade totals</h2>
                {selectProperties.length > 1 && (
                    <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        Group by
                        <select
                            value={courseProperty.id}
                            onChange={(e) => setPickedId(e.target.value)}
                            className="rounded border border-input bg-background px-2 py-1 text-xs text-foreground"
                        >
                            {selectProperties.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.name}
                                </option>
                            ))}
                        </select>
                    </label>
                )}
            </div>
            {courses.length === 0 ? (
                <p className="text-sm text-muted-foreground">No grades entered yet.</p>
            ) : (
                <div className="overflow-x-auto rounded-lg border bg-card shadow-sm">
                    <table className="w-full border-collapse text-sm">
                        <thead>
                            <tr className="bg-muted/50 text-left">
                                <th className="border-b px-4 py-2 font-semibold">{courseProperty.name}</th>
                                <th className="border-b px-4 py-2 font-semibold">Average so far</th>
                                <th className="border-b px-4 py-2 font-semibold">Points earned</th>
                                <th className="border-b px-4 py-2 font-semibold">Weight graded</th>
                            </tr>
                        </thead>
                        <tbody className="[&>tr:last-child>td]:border-b-0">
                            {courses.map((course) => (
                                <tr key={course.optionId ?? 'none'}>
                                    <td className="border-b px-4 py-2">
                                        <span className="flex items-center gap-2">
                                            <span
                                                className="inline-block size-2 shrink-0 rounded-full"
                                                style={{ backgroundColor: getOptionColor(course.color) }}
                                            />
                                            {course.label}
                                        </span>
                                    </td>
                                    <td className="border-b px-4 py-2">
                                        <span className="font-semibold">
                                            {course.average === null ? 'Not graded yet' : `${course.average.toFixed(1)}%`}
                                        </span>
                                        {course.isUnweighted && (
                                            <span className="block text-xs text-muted-foreground">plain average, no weights</span>
                                        )}
                                        {course.skippedCount > 0 && (
                                            <span className="block text-xs text-muted-foreground">
                                                {course.skippedCount} without a weight not counted
                                            </span>
                                        )}
                                    </td>
                                    <td className="border-b px-4 py-2">
                                        {course.gradedWeight > 0 ? `${course.earned.toFixed(1)} pts` : '-'}
                                    </td>
                                    <td className="border-b px-4 py-2">
                                        {course.totalWeight > 0
                                            ? `${formatNumber(course.gradedWeight)}% of ${formatNumber(course.totalWeight)}% entered`
                                            : '-'}
                                        {Number(course.totalWeight.toFixed(1)) > 100 && (
                                            <span className="block text-xs text-destructive">weights add up to over 100%</span>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}
