import { Router } from "express";
import {
  getSessionTemplates,
  createSessionTemplate,
  updateSessionTemplate,
  deleteSessionTemplate,
  prepareSessionTemplate,
} from "../controllers/sessionTemplateController";
import { authenticateToken } from "../middleware/auth";

const router = Router();

// Toutes les routes nécessitent une authentification (coach uniquement, vérifié en contrôleur)
router.use(authenticateToken);

router.get("/", getSessionTemplates);
router.post("/", createSessionTemplate);
router.get("/:id/prepare", prepareSessionTemplate);
router.put("/:id", updateSessionTemplate);
router.delete("/:id", deleteSessionTemplate);

export default router;
