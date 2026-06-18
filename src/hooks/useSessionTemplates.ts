import { useCallback, useEffect, useState } from "react";
import {
  SessionTemplate,
  PreparedTemplateExercise,
} from "../types";
import API_URL from "../config/api";

function authHeaders() {
  const token = localStorage.getItem("token");
  if (!token) throw new Error("Non authentifié");
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

interface TemplateExerciseInput {
  exerciseId?: string;
  exerciseName: string;
  sets: number;
  repsUniform: number;
  weightKg?: number;
  restSeconds?: number;
  orderIndex?: number;
}

/**
 * Gère les modèles de séance d'un coach : liste, création, suppression,
 * et préparation (préremplissage incrémenté) pour un client donné.
 */
export function useSessionTemplates() {
  const [templates, setTemplates] = useState<SessionTemplate[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTemplates = useCallback(async () => {
    try {
      setIsLoading(true);
      const response = await fetch(`${API_URL}/session-templates`, {
        headers: authHeaders(),
      });
      if (!response.ok) {
        throw new Error("Erreur lors de la récupération des modèles");
      }
      const data = await response.json();
      setTemplates(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Une erreur est survenue");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTemplates();
  }, [fetchTemplates]);

  const createTemplate = useCallback(
    async (name: string, exercises: TemplateExerciseInput[]) => {
      const response = await fetch(`${API_URL}/session-templates`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ name, exercises }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(
          body?.message ||
            `Erreur lors de la création du modèle (HTTP ${response.status})`
        );
      }
      const data = await response.json();
      await fetchTemplates();
      return data as SessionTemplate;
    },
    [fetchTemplates]
  );

  const deleteTemplate = useCallback(
    async (id: string) => {
      const response = await fetch(`${API_URL}/session-templates/${id}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (!response.ok) {
        throw new Error("Erreur lors de la suppression du modèle");
      }
      await fetchTemplates();
    },
    [fetchTemplates]
  );

  /**
   * Prépare un modèle pour un client : renvoie les exercices préremplis
   * (reps/séries/poids incrémentés depuis la dernière séance, sinon 6x5).
   */
  const prepareTemplate = useCallback(
    async (
      id: string,
      studentId?: string | null
    ): Promise<PreparedTemplateExercise[]> => {
      const params = studentId ? `?studentId=${studentId}` : "";
      const response = await fetch(
        `${API_URL}/session-templates/${id}/prepare${params}`,
        { headers: authHeaders() }
      );
      if (!response.ok) {
        throw new Error("Erreur lors de la préparation du modèle");
      }
      const data = await response.json();
      return data.exercises as PreparedTemplateExercise[];
    },
    []
  );

  return {
    templates,
    isLoading,
    error,
    fetchTemplates,
    createTemplate,
    deleteTemplate,
    prepareTemplate,
  };
}
