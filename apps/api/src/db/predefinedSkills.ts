import { FastifyInstance } from 'fastify';
import { AppConfig } from '../config/env';
import { PredefinedSkillModel } from './models';
import { requireRecruiterAuth } from '../modules/auth/authGuard';

export const PREDEFINED_SKILLS_CATALOG = [
  { _id: 'skill-javascript', name: 'JavaScript', category: 'LANGUAGE', default_importance: 'HIGH', default_proficiency: 'ADVANCED', default_weightage: 15 },
  { _id: 'skill-typescript', name: 'TypeScript', category: 'LANGUAGE', default_importance: 'HIGH', default_proficiency: 'ADVANCED', default_weightage: 15 },
  { _id: 'skill-python', name: 'Python', category: 'LANGUAGE', default_importance: 'HIGH', default_proficiency: 'ADVANCED', default_weightage: 15 },
  { _id: 'skill-java', name: 'Java', category: 'LANGUAGE', default_importance: 'HIGH', default_proficiency: 'ADVANCED', default_weightage: 15 },
  { _id: 'skill-go', name: 'Go', category: 'LANGUAGE', default_importance: 'MEDIUM', default_proficiency: 'INTERMEDIATE', default_weightage: 12 },
  { _id: 'skill-cpp', name: 'C++', category: 'LANGUAGE', default_importance: 'MEDIUM', default_proficiency: 'INTERMEDIATE', default_weightage: 12 },
  { _id: 'skill-nodejs', name: 'Node.js', category: 'FRAMEWORK', default_importance: 'HIGH', default_proficiency: 'ADVANCED', default_weightage: 15 },
  { _id: 'skill-react', name: 'React', category: 'FRAMEWORK', default_importance: 'HIGH', default_proficiency: 'INTERMEDIATE', default_weightage: 12 },
  { _id: 'skill-nextjs', name: 'Next.js', category: 'FRAMEWORK', default_importance: 'MEDIUM', default_proficiency: 'INTERMEDIATE', default_weightage: 10 },
  { _id: 'skill-mongodb', name: 'MongoDB', category: 'DATABASE', default_importance: 'HIGH', default_proficiency: 'INTERMEDIATE', default_weightage: 12 },
  { _id: 'skill-sql', name: 'SQL', category: 'DATABASE', default_importance: 'MEDIUM', default_proficiency: 'INTERMEDIATE', default_weightage: 10 },
  { _id: 'skill-redis', name: 'Redis', category: 'DATABASE', default_importance: 'MEDIUM', default_proficiency: 'INTERMEDIATE', default_weightage: 10 },
  { _id: 'skill-dsa', name: 'Data Structures & Algorithms', category: 'DSA', default_importance: 'HIGH', default_proficiency: 'ADVANCED', default_weightage: 20 },
  { _id: 'skill-rest-apis', name: 'REST APIs & Microservices', category: 'ARCHITECTURE', default_importance: 'HIGH', default_proficiency: 'ADVANCED', default_weightage: 12 },
  { _id: 'skill-system-design', name: 'System Design & Scalability', category: 'ARCHITECTURE', default_importance: 'MEDIUM', default_proficiency: 'INTERMEDIATE', default_weightage: 12 },
  { _id: 'skill-docker', name: 'Docker & Containers', category: 'TOOL', default_importance: 'MEDIUM', default_proficiency: 'INTERMEDIATE', default_weightage: 8 },
  { _id: 'skill-cloud', name: 'AWS / Cloud Infrastructure', category: 'CLOUD', default_importance: 'MEDIUM', default_proficiency: 'INTERMEDIATE', default_weightage: 10 },
  { _id: 'skill-testing', name: 'Automated Testing', category: 'TECHNICAL', default_importance: 'MEDIUM', default_proficiency: 'INTERMEDIATE', default_weightage: 8 },
  { _id: 'skill-communication', name: 'Communication & Collaboration', category: 'SOFT_SKILL', default_importance: 'MEDIUM', default_proficiency: 'INTERMEDIATE', default_weightage: 8 },
  { _id: 'skill-leadership', name: 'Ownership & Leadership', category: 'SOFT_SKILL', default_importance: 'MEDIUM', default_proficiency: 'INTERMEDIATE', default_weightage: 8 },
];

/**
 * Seeds ONLY the predefined skill taxonomy into `predefined_skills`.
 * All transactional collections remain completely empty until live user data is created.
 */
export async function ensurePredefinedSkillsSeeded(): Promise<number> {
  const ops = PREDEFINED_SKILLS_CATALOG.map((skill) => ({
    updateOne: {
      filter: { _id: skill._id },
      update: { $setOnInsert: skill },
      upsert: true,
    },
  }));
  await PredefinedSkillModel.bulkWrite(ops);
  return PREDEFINED_SKILLS_CATALOG.length;
}

export async function registerSkillCatalogRoutes(
  app: FastifyInstance,
  config: AppConfig
): Promise<void> {
  app.get('/api/v1/skills/catalog', async (request, reply) => {
    await requireRecruiterAuth(request, config);
    const skills = await PredefinedSkillModel.find({}).sort({ category: 1, name: 1 }).lean();
    return reply.send({
      success: true,
      data: { skills },
      meta: { request_id: request.id },
    });
  });
}
