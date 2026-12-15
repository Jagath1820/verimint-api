import type { Request, Response } from 'express'
import { AboutService } from './about.class'

export class AboutController {
  constructor(private readonly service: AboutService) {}

  about = (_req: Request, res: Response): void => {
    res.status(200).json(this.service.getAbout())
  }

  didDocument = (_req: Request, res: Response): void => {
    res.status(200).json(this.service.getDidDocument())
  }
}
