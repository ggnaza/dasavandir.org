/** The public-safe slice of a course shown in the landing-page "Featured courses" section. */
export interface CoursePreview {
  id: string;
  title: string;
  description: string | null;
  cover_image_url: string | null;
  is_paid: boolean;
  price_amd: number | null;
  language: string | null;
  category: string | null;
}

/** Resolve which courses a "Featured courses" section shows: hand-picked order, else newest. */
export function pickCourses(all: CoursePreview[], courseIds: string[], limit: number): CoursePreview[] {
  if (courseIds.length > 0) {
    const byId = new Map(all.map((c) => [c.id, c]));
    return courseIds.map((id) => byId.get(id)).filter((c): c is CoursePreview => !!c);
  }
  return all.slice(0, limit);
}
