import { Request, Response } from "express";
import prisma from "../config/database";

/**
 * Extrait userId du token et gère l'erreur d'authentification.
 */
function getUserIdFromRequest(req: Request, res: Response): string | undefined {
  const userPayload = (req as any).user;
  const userId = userPayload && (userPayload.userId || userPayload.id);
  if (!userId) {
    res
      .status(401)
      .json({ message: "Utilisateur non authentifié (userId manquant)" });
    return undefined;
  }
  return userId;
}

/** Vérifie que l'utilisateur est un coach. Renvoie le coach ou null (et répond 403). */
async function requireCoach(coachId: string, res: Response) {
  const coach = await prisma.user.findUnique({
    where: { id: coachId },
    select: { id: true, role: true },
  });
  if (!coach || coach.role !== "coach") {
    res.status(403).json({
      message: "Seuls les coaches peuvent gérer des modèles de séance.",
    });
    return null;
  }
  return coach;
}

const DEFAULT_SETS = 6;
const DEFAULT_REPS = 5;

/** GET /session-templates — liste les modèles du coach connecté. */
export async function getSessionTemplates(req: Request, res: Response) {
  try {
    const coachId = getUserIdFromRequest(req, res);
    if (!coachId) return;
    if (!(await requireCoach(coachId, res))) return;

    const templates = await prisma.sessionTemplate.findMany({
      where: { coachId },
      include: {
        exercises: { orderBy: { orderIndex: "asc" } },
      },
      orderBy: { updatedAt: "desc" },
    });

    res.json(templates);
  } catch (error) {
    console.log("Error getSessionTemplates:", error);
    res.status(500).json({ message: "Une erreur est survenue" });
  }
}

/** POST /session-templates — crée un modèle à partir d'une liste d'exercices. */
export async function createSessionTemplate(req: Request, res: Response) {
  try {
    const coachId = getUserIdFromRequest(req, res);
    if (!coachId) return;
    if (!(await requireCoach(coachId, res))) return;

    const { name, exercises } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ message: "Le nom du modèle est requis." });
    }
    if (!Array.isArray(exercises) || exercises.length === 0) {
      return res
        .status(400)
        .json({ message: "Au moins un exercice est requis." });
    }

    const template = await prisma.sessionTemplate.create({
      data: {
        coachId,
        name: name.trim(),
        exercises: {
          create: exercises.map((ex: any, index: number) => ({
            // On ne garde l'exerciseId que pour les exercices de bibliothèque (id réel).
            // Les exercices custom (id "custom-...") sont résolus par nom à l'application.
            exerciseId:
              ex.exerciseId && !String(ex.exerciseId).startsWith("custom-")
                ? ex.exerciseId
                : null,
            exerciseName: ex.exerciseName,
            defaultSets: Number(ex.sets) || DEFAULT_SETS,
            defaultReps: Number(ex.repsUniform) || DEFAULT_REPS,
            defaultWeightKg:
              ex.weightKg !== undefined && ex.weightKg !== null
                ? Number(ex.weightKg)
                : null,
            restSeconds:
              ex.restSeconds !== undefined && ex.restSeconds !== null
                ? Number(ex.restSeconds)
                : null,
            orderIndex: ex.orderIndex !== undefined ? ex.orderIndex : index,
          })),
        },
      },
      include: { exercises: { orderBy: { orderIndex: "asc" } } },
    });

    res.status(201).json(template);
  } catch (error) {
    console.log("Error createSessionTemplate:", error);
    res.status(500).json({ message: "Une erreur est survenue" });
  }
}

/** PUT /session-templates/:id — renomme et/ou remplace les exercices d'un modèle. */
export async function updateSessionTemplate(req: Request, res: Response) {
  try {
    const coachId = getUserIdFromRequest(req, res);
    if (!coachId) return;
    if (!(await requireCoach(coachId, res))) return;

    const { id } = req.params;
    const { name, exercises } = req.body;

    const existing = await prisma.sessionTemplate.findFirst({
      where: { id, coachId },
      select: { id: true },
    });
    if (!existing) {
      return res.status(404).json({ message: "Modèle non trouvé." });
    }

    // Si des exercices sont fournis, on remplace l'ensemble (delete + recreate).
    const template = await prisma.sessionTemplate.update({
      where: { id },
      data: {
        ...(name && name.trim() ? { name: name.trim() } : {}),
        ...(Array.isArray(exercises)
          ? {
              exercises: {
                deleteMany: {},
                create: exercises.map((ex: any, index: number) => ({
                  exerciseId:
                    ex.exerciseId &&
                    !String(ex.exerciseId).startsWith("custom-")
                      ? ex.exerciseId
                      : null,
                  exerciseName: ex.exerciseName,
                  defaultSets: Number(ex.sets) || DEFAULT_SETS,
                  defaultReps: Number(ex.repsUniform) || DEFAULT_REPS,
                  defaultWeightKg:
                    ex.weightKg !== undefined && ex.weightKg !== null
                      ? Number(ex.weightKg)
                      : null,
                  restSeconds:
                    ex.restSeconds !== undefined && ex.restSeconds !== null
                      ? Number(ex.restSeconds)
                      : null,
                  orderIndex:
                    ex.orderIndex !== undefined ? ex.orderIndex : index,
                })),
              },
            }
          : {}),
      },
      include: { exercises: { orderBy: { orderIndex: "asc" } } },
    });

    res.json(template);
  } catch (error) {
    console.log("Error updateSessionTemplate:", error);
    res.status(500).json({ message: "Une erreur est survenue" });
  }
}

/** DELETE /session-templates/:id */
export async function deleteSessionTemplate(req: Request, res: Response) {
  try {
    const coachId = getUserIdFromRequest(req, res);
    if (!coachId) return;
    if (!(await requireCoach(coachId, res))) return;

    const { id } = req.params;
    const existing = await prisma.sessionTemplate.findFirst({
      where: { id, coachId },
      select: { id: true },
    });
    if (!existing) {
      return res.status(404).json({ message: "Modèle non trouvé." });
    }

    await prisma.sessionTemplate.delete({ where: { id } });
    res.json({ message: "Modèle supprimé." });
  } catch (error) {
    console.log("Error deleteSessionTemplate:", error);
    res.status(500).json({ message: "Une erreur est survenue" });
  }
}

/**
 * GET /session-templates/:id/prepare?studentId=...
 * Renvoie les exercices du modèle préremplis pour un client donné (ou pour le coach
 * lui-même si studentId absent) : reps/séries/poids repris de la dernière séance du
 * client pour cet exercice, puis reps +1. Sans historique : 6 séries de 5 reps.
 */
export async function prepareSessionTemplate(req: Request, res: Response) {
  try {
    const coachId = getUserIdFromRequest(req, res);
    if (!coachId) return;
    if (!(await requireCoach(coachId, res))) return;

    const { id } = req.params;
    const studentId = req.query.studentId as string | undefined;

    const template = await prisma.sessionTemplate.findFirst({
      where: { id, coachId },
      include: {
        exercises: {
          orderBy: { orderIndex: "asc" },
          include: { exercise: true },
        },
      },
    });
    if (!template) {
      return res.status(404).json({ message: "Modèle non trouvé." });
    }

    // Cible : un élève du coach, ou le coach lui-même.
    let targetUserId = coachId;
    if (studentId) {
      const student = await prisma.user.findFirst({
        where: { id: studentId, coachId },
        select: { id: true },
      });
      if (!student) {
        return res.status(404).json({
          message: "Élève non trouvé ou vous n'avez pas accès à cet élève.",
        });
      }
      targetUserId = studentId;
    }

    const prepared = [];
    for (const tplEx of template.exercises) {
      // On cherche la dernière occurrence de cet exercice (par nom) chez le client.
      const last = await prisma.sessionExercise.findFirst({
        where: {
          session: { userId: targetUserId },
          exercise: {
            name: { equals: tplEx.exerciseName, mode: "insensitive" },
          },
        },
        orderBy: { session: { date: "desc" } },
        include: { exercise: true, session: { select: { date: true } } },
      });

      let sets: number;
      let repsUniform: number;
      let weightKg: number;
      let exerciseId: string;

      if (last) {
        // reps précédentes : repsUniform sinon moyenne des repsPerSet.
        let prevReps = last.repsUniform ?? 0;
        if (!prevReps && Array.isArray(last.repsPerSet)) {
          const arr = (last.repsPerSet as number[]).filter(
            (n) => typeof n === "number"
          );
          if (arr.length) {
            prevReps = Math.round(
              arr.reduce((a, b) => a + b, 0) / arr.length
            );
          }
        }
        if (!prevReps) prevReps = DEFAULT_REPS;

        sets = last.sets || DEFAULT_SETS;
        repsUniform = prevReps + 1; // incrément : reps +1
        weightKg = last.weightKg ?? tplEx.defaultWeightKg ?? 0;
        // id réel de l'exercice chez ce client (valable bibliothèque + custom).
        exerciseId = last.exerciseId;
      } else {
        // Pas d'historique : valeurs par défaut du modèle.
        sets = tplEx.defaultSets || DEFAULT_SETS;
        repsUniform = tplEx.defaultReps || DEFAULT_REPS;
        weightKg = tplEx.defaultWeightKg ?? 0;
        // Bibliothèque : id réel. Custom sans historique : placeholder résolu par nom.
        exerciseId =
          tplEx.exerciseId && tplEx.exercise && !tplEx.exercise.isCustom
            ? tplEx.exerciseId
            : `custom-tpl-${tplEx.orderIndex}`;
      }

      prepared.push({
        exerciseId,
        exerciseName: tplEx.exerciseName,
        sets,
        repsUniform,
        weightKg,
        restSeconds: tplEx.restSeconds ?? 90,
        fromHistory: !!last,
      });
    }

    res.json({ templateId: template.id, name: template.name, exercises: prepared });
  } catch (error) {
    console.log("Error prepareSessionTemplate:", error);
    res.status(500).json({ message: "Une erreur est survenue" });
  }
}
