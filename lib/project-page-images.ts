export const removedProjectImage = '__project_image_removed__';
export const defaultCostPlanImage = '/images/project-cost-plan.png';

export function resolveProjectPageImage(slug: string, index: number, id: string | null, url: string | null) {
  if (slug === 'maliyet-yonetimi' && index === 0) {
    if (id === removedProjectImage) return { id, url: null };
    if (!id) return { id: null, url: defaultCostPlanImage };
  }
  return { id, url };
}
